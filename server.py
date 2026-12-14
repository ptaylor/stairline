"""StairLíne's local FastAPI server.

The server is the only place the OpenRouter key is touched. It serves the
vanilla front end, validates the HTTP boundary, and stores timelines as atomic
JSON directories. It binds localhost by default; there is no authentication, so
it is not a LAN service.
"""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import config
from demo import DemoLLMClient, seed_demo_timeline
from jobs import GatherSession, GenerationJob, JobManager
from model_catalogue import load_catalogue
from llm import (
    LLMClient,
    LLMError,
    MAX_GATHER_TURNS,
    create_timeline,
    gather_turn,
    sum_usage,
)
from models import (
    Bounds,
    Counts,
    GatherConfirm,
    GatherDraftUpdate,
    GatherMessage,
    GatherStart,
    HealthResponse,
    Settings,
    SettingsResponse,
    TimelineContent,
    TimelineLLM,
    TimelineMeta,
    TimelinePatch,
    TimelineSaveRequest,
    TimelineSort,
)
from prompts import resolve_prompts
from storage import (
    StorageError,
    TimelineCorrupt,
    TimelineExists,
    TimelineNotFound,
    TimelineStore,
    new_id,
    utc_now,
)

log = logging.getLogger("stairline.server")

APP_VERSION = "0.1.0"
BASE_DIR = Path(__file__).resolve().parent
INDEX_HTML = BASE_DIR / "index.html"
JS_DIR = BASE_DIR / "js"
ICON_DIR = BASE_DIR / "icons"

CSP = (
    "default-src 'none'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; "
    "connect-src 'self'; "
    "font-src 'self'; "
    "object-src 'none'; "
    "base-uri 'none'; "
    "form-action 'none'; "
    "frame-ancestors 'none'"
)

ICON_FILES = {
    "icon.svg": "image/svg+xml",
    "icon-64.png": "image/png",
    "icon-192.png": "image/png",
    "icon-256.png": "image/png",
    "icon-512.png": "image/png",
    "apple-touch-icon.png": "image/png",
    "favicon.ico": "image/x-icon",
}

MAX_BODY_BYTES = 2 * 1024 * 1024
STATE_CHANGING = {"POST", "PUT", "PATCH", "DELETE"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    demo_root: Path | None = None
    if config.demo_mode() and not (
        os.environ.get("STAIRLINE_CONFIG_DIR") and os.environ.get("STAIRLINE_STATE_DIR")
    ):
        # Direct ``uvicorn`` or ``STAIRLINE_DEMO=1`` without the launcher: keep
        # demo data away from the real XDG directories no matter how it started.
        demo_root = Path(tempfile.mkdtemp(prefix="stairline-demo-"))
        os.environ["STAIRLINE_CONFIG_DIR"] = str(demo_root / "config")
        os.environ["STAIRLINE_STATE_DIR"] = str(demo_root / "state")
    config.ensure_dirs()
    if config.demo_mode():
        seed_demo_timeline(TimelineStore(config.timelines_dir()))
    else:
        config.seed_settings()
    app.state.http = httpx.AsyncClient()
    app.state.jobs = JobManager()
    try:
        yield
    finally:
        await app.state.jobs.close()
        await app.state.http.aclose()
        if demo_root is not None:
            shutil.rmtree(demo_root, ignore_errors=True)


app = FastAPI(title="StairLíne", version=APP_VERSION, lifespan=lifespan)


def get_store() -> TimelineStore:
    return TimelineStore(config.timelines_dir())


def get_settings() -> Settings:
    return config.load_settings()


def get_http(request: Request) -> httpx.AsyncClient:
    return request.app.state.http


def get_jobs(request: Request) -> JobManager:
    return request.app.state.jobs


def _require_llm(settings: Settings, phase: str) -> str:
    if config.demo_mode():
        return "demo"
    if not config.key_configured():
        raise HTTPException(
            status_code=503,
            detail="Neither STAIRLINE_OPENROUTER_API_KEY nor OPENROUTER_API_KEY is set. Set one in the shell or .env, then restart.",
        )
    model = settings.gather.model if phase == "gather" else settings.create.model
    if not model:
        raise HTTPException(
            status_code=503,
            detail=f"Set a {phase} model in Settings before using the LLM.",
        )
    return config.api_key()


def _session(session_id: str, jobs: JobManager) -> GatherSession:
    session = jobs.get_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Gather session not found.")
    return session


def _job(job_id: str, jobs: JobManager) -> GenerationJob:
    job = jobs.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Generation job not found.")
    return job


def _append_assistant(session: GatherSession, result: dict) -> None:
    session.messages.append(
        {
            "role": "assistant",
            "text": result.get("assistant") or result.get("reply") or "Ready.",
            "at": utc_now(),
        }
    )
    session.draft = result["draft"]
    session.ready = bool(result["ready"])
    session.warnings = result.get("warnings") or []
    session.error = None
    session.status = "ready" if session.ready else "asking"


async def _run_gather(
    *,
    session: GatherSession,
    settings: Settings,
    http: httpx.AsyncClient,
) -> dict:
    api_key = _require_llm(settings, "gather")
    if session.turns >= MAX_GATHER_TURNS:
        raise HTTPException(
            status_code=409,
            detail="That is enough clarification for the first version. Use these details.",
        )
    session.turns += 1
    session.status = "asking"
    session.error = None
    prompts = resolve_prompts(settings)
    client = DemoLLMClient(draft=session.draft) if config.demo_mode() else LLMClient(http, api_key)
    try:
        result, records = await gather_turn(
            client,
            settings.gather,
            prompts,
            session.messages,
            session.draft,
        )
    except LLMError as exc:
        session.calls.extend(exc.records)
        session.error = exc.message
        session.status = "failed"
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    session.calls.extend(records)
    _append_assistant(session, result)
    return result


async def _run_generation(
    *,
    job: GenerationJob,
    session: GatherSession,
    settings: Settings,
    http: httpx.AsyncClient,
) -> None:
    job.status = "running"
    job.phase = "waiting_for_model"
    job.started_at = utc_now()
    job.finished_at = None
    job.error = None
    job.warnings = []
    job.result = None
    try:
        api_key = _require_llm(settings, "create")
        confirmed = session.confirmed_draft or {}
        bounds = Bounds.model_validate(confirmed.get("bounds"))
        prompts = resolve_prompts(settings)
        client = DemoLLMClient() if config.demo_mode() else LLMClient(http, api_key)
        content, warnings, records = await create_timeline(
            client,
            settings.create,
            prompts,
            name=str(confirmed.get("name") or ""),
            description=str(confirmed.get("description") or ""),
            bounds=bounds,
            max_tracks=settings.limits.max_tracks,
            max_events=settings.limits.max_events,
            max_generated_events=settings.limits.max_generated_events,
        )
        job.calls.extend(records)
        job.warnings = warnings
        job.result = content.model_dump(mode="json")
        job.status = "done"
        job.phase = "done"
    except LLMError as exc:
        job.calls.extend(exc.records)
        job.error = exc.message
        job.status = "failed"
        job.phase = "failed"
    except asyncio.CancelledError:
        job.error = "Cancelled."
        job.status = "cancelled"
        job.phase = "cancelled"
    except Exception as exc:  # noqa: BLE001 - the job must report a usable error
        job.error = str(exc)
        job.status = "failed"
        job.phase = "failed"
    finally:
        job.finished_at = utc_now()
        job.task = None


def _origin_allowed(origin: str, request: Request) -> bool:
    """A local-only defence: state-changing requests must come from localhost."""
    if not origin or origin == "null":
        return False
    parsed = urlparse(origin)
    if parsed.scheme not in {"http", "https"}:
        return False
    host = (parsed.hostname or "").lower()
    if host not in {"127.0.0.1", "localhost", "::1"}:
        return False
    # A different local port is still a different page; require the request's
    # own port when one is present.
    if parsed.port and request.url.port and parsed.port != request.url.port:
        return False
    return True


@app.middleware("http")
async def security_and_cache_headers(request: Request, call_next):
    if (
        request.method in STATE_CHANGING
        and request.url.path.startswith("/api/")
        and request.headers.get("origin")
        and not _origin_allowed(request.headers["origin"], request)
    ):
        return JSONResponse(
            status_code=403,
            content={"error": {"code": "origin_rejected", "message": "Origin not allowed."}},
        )

    content_length = request.headers.get("content-length")
    if (
        request.method in STATE_CHANGING
        and request.url.path.startswith("/api/")
        and content_length
        and content_length.isdigit()
        and int(content_length) > MAX_BODY_BYTES
    ):
        return JSONResponse(
            status_code=413,
            content={"error": {"code": "too_large", "message": "Request body is too large."}},
        )

    response = await call_next(request)
    response.headers["Content-Security-Policy"] = CSP
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    response.headers["X-Frame-Options"] = "DENY"
    # Local modules are edited in place; never let a browser reuse a stale
    # app.js or js/** response after a reload.
    response.headers["Cache-Control"] = "no-cache"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "validation_error",
                "message": "The request did not validate.",
                "details": jsonable_encoder(exc.errors()),
            }
        },
    )


@app.exception_handler(HTTPException)
async def http_error_handler(_request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": "http_error", "message": str(exc.detail)}},
        headers=exc.headers,
    )


@app.exception_handler(StorageError)
async def storage_error_handler(_request: Request, exc: StorageError):
    if isinstance(exc, TimelineNotFound):
        status, code = 404, "not_found"
    elif isinstance(exc, TimelineExists):
        status, code = 409, "already_exists"
    elif isinstance(exc, TimelineCorrupt):
        status, code = 500, "corrupt_timeline"
    else:
        status, code = 500, "storage_error"
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": str(exc)}})


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(INDEX_HTML, media_type="text/html")


@app.get("/app.js", include_in_schema=False)
def app_js() -> FileResponse:
    return FileResponse(BASE_DIR / "app.js", media_type="text/javascript")


@app.get("/styles.css", include_in_schema=False)
def styles_css() -> FileResponse:
    return FileResponse(BASE_DIR / "styles.css", media_type="text/css")


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> FileResponse:
    return FileResponse(ICON_DIR / "favicon.ico", media_type="image/x-icon")


@app.get("/icons/{name}", include_in_schema=False)
def icon(name: str) -> FileResponse:
    media_type = ICON_FILES.get(name)
    if media_type is None:
        raise HTTPException(status_code=404, detail="icon not found")
    path = ICON_DIR / name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="icon not found")
    return FileResponse(path, media_type=media_type)


if JS_DIR.is_dir():
    app.mount("/js", StaticFiles(directory=JS_DIR), name="js")


@app.get("/api/health", response_model=HealthResponse)
def health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    demo = config.demo_mode()
    return HealthResponse(
        version=APP_VERSION,
        configured=config.is_configured(settings),
        key_configured=config.key_configured(),
        gather_model="demo" if demo else settings.gather.model,
        create_model="demo" if demo else settings.create.model,
        demo=demo,
    )


@app.get("/api/models")
def model_catalogue() -> dict:
    """The committed OpenRouter snapshot used by the Settings model picker."""
    return load_catalogue()


@app.get("/api/timelines")
def list_timelines(
    sort: TimelineSort = "updated",
    q: str = Query(default="", max_length=200),
    store: TimelineStore = Depends(get_store),
):
    return store.list_summaries(sort=sort, query=q)


@app.get("/api/timelines/{timeline_id}")
def get_timeline(
    timeline_id: str,
    store: TimelineStore = Depends(get_store),
):
    meta, content = store.get(timeline_id)
    return {"meta": meta.model_dump(mode="json"), "content": content.model_dump(mode="json")}


@app.patch("/api/timelines/{timeline_id}")
def patch_timeline(
    timeline_id: str,
    patch: TimelinePatch,
    store: TimelineStore = Depends(get_store),
):
    meta = store.update_meta(
        timeline_id,
        name=patch.name,
        description=patch.description,
    )
    return meta.model_dump(mode="json")


@app.delete("/api/timelines/{timeline_id}", status_code=204)
def delete_timeline(
    timeline_id: str,
    store: TimelineStore = Depends(get_store),
):
    store.delete(timeline_id)
    return Response(status_code=204)


@app.get("/api/timelines/{timeline_id}/metadata")
def timeline_metadata(
    timeline_id: str,
    store: TimelineStore = Depends(get_store),
):
    meta = store.get_meta(timeline_id)
    llm = store.get_llm(timeline_id)
    return {
        "meta": meta.model_dump(mode="json"),
        "llm": llm.model_dump(mode="json"),
    }


@app.get("/api/settings", response_model=SettingsResponse)
def read_settings(settings: Settings = Depends(get_settings)) -> SettingsResponse:
    return SettingsResponse(
        settings=settings,
        configured=config.is_configured(settings),
        key_configured=config.key_configured(),
        demo=config.demo_mode(),
    )


@app.put("/api/settings", response_model=SettingsResponse)
def write_settings(payload: Settings) -> SettingsResponse:
    saved = config.save_settings(payload)
    return SettingsResponse(
        settings=saved,
        configured=config.is_configured(saved),
        key_configured=config.key_configured(),
        demo=config.demo_mode(),
    )


# ---------------------------------------------------------------------------
# Requirements gathering


@app.post("/api/gather/sessions", status_code=201)
def create_gather_session(
    payload: GatherStart,
    settings: Settings = Depends(get_settings),
    jobs: JobManager = Depends(get_jobs),
):
    _require_llm(settings, "gather")
    session = jobs.new_session(
        model=settings.gather.model,
        name=payload.name,
        description=payload.description,
    )
    return session.view()


@app.get("/api/gather/sessions/{session_id}")
def get_gather_session(
    session_id: str,
    jobs: JobManager = Depends(get_jobs),
):
    return _session(session_id, jobs).view()


@app.patch("/api/gather/sessions/{session_id}")
def patch_gather_session(
    session_id: str,
    payload: GatherDraftUpdate,
    jobs: JobManager = Depends(get_jobs),
):
    session = _session(session_id, jobs)
    if session.task is not None and not session.task.done():
        raise HTTPException(status_code=409, detail="Wait for the assistant to finish first.")
    if payload.name is not None:
        session.draft["name"] = payload.name
    if payload.description is not None:
        session.draft["description"] = payload.description
    if payload.bounds is not None:
        session.draft["bounds"] = payload.bounds.model_dump(mode="json")
    return session.view()


@app.post("/api/gather/sessions/{session_id}/start")
async def start_gather_session(
    session_id: str,
    settings: Settings = Depends(get_settings),
    jobs: JobManager = Depends(get_jobs),
    http: httpx.AsyncClient = Depends(get_http),
):
    session = _session(session_id, jobs)
    if session.task is not None and not session.task.done():
        raise HTTPException(status_code=409, detail="The assistant is already thinking.")
    if session.status in {"asking", "ready", "confirmed"}:
        raise HTTPException(status_code=409, detail="This gathering session has already started.")
    _require_llm(settings, "gather")
    session.task = asyncio.current_task()
    try:
        await _run_gather(session=session, settings=settings, http=http)
        return session.view()
    except asyncio.CancelledError:
        session.status = "cancelled"
        session.error = "Stopped."
        return session.view()
    finally:
        session.task = None


@app.post("/api/gather/sessions/{session_id}/messages")
async def send_gather_message(
    session_id: str,
    payload: GatherMessage,
    settings: Settings = Depends(get_settings),
    jobs: JobManager = Depends(get_jobs),
    http: httpx.AsyncClient = Depends(get_http),
):
    session = _session(session_id, jobs)
    if session.task is not None and not session.task.done():
        raise HTTPException(status_code=409, detail="The assistant is already thinking.")
    if session.status == "confirmed":
        raise HTTPException(status_code=409, detail="These details are already confirmed.")
    if session.turns >= MAX_GATHER_TURNS:
        raise HTTPException(
            status_code=409,
            detail="That is enough clarification for the first version. Use these details.",
        )
    _require_llm(settings, "gather")
    session.messages.append(
        {"role": "user", "text": payload.message, "at": utc_now()}
    )
    session.task = asyncio.current_task()
    try:
        await _run_gather(session=session, settings=settings, http=http)
        return session.view()
    except asyncio.CancelledError:
        session.status = "cancelled"
        session.error = "Stopped."
        return session.view()
    finally:
        session.task = None


@app.post("/api/gather/sessions/{session_id}/cancel")
def cancel_gather_session(
    session_id: str,
    jobs: JobManager = Depends(get_jobs),
):
    session = _session(session_id, jobs)
    if session.task is not None and not session.task.done():
        session.task.cancel()
    session.status = "cancelled"
    session.error = "Stopped."
    return session.view()


@app.delete("/api/gather/sessions/{session_id}", status_code=204)
def delete_gather_session(
    session_id: str,
    jobs: JobManager = Depends(get_jobs),
):
    if not jobs.discard_session(session_id):
        raise HTTPException(status_code=404, detail="Gather session not found.")
    return Response(status_code=204)


@app.post("/api/gather/sessions/{session_id}/confirm")
def confirm_gather_session(
    session_id: str,
    payload: GatherConfirm,
    jobs: JobManager = Depends(get_jobs),
):
    session = _session(session_id, jobs)
    if session.task is not None and not session.task.done():
        raise HTTPException(status_code=409, detail="Wait for the assistant to finish first.")
    session.draft = payload.model_dump(mode="json")
    session.confirmed_draft = payload.model_dump(mode="json")
    session.ready = True
    session.status = "confirmed"
    session.error = None
    return session.view()


@app.post("/api/gather/sessions/{session_id}/generate", status_code=202)
async def generate_from_session(
    session_id: str,
    settings: Settings = Depends(get_settings),
    jobs: JobManager = Depends(get_jobs),
    http: httpx.AsyncClient = Depends(get_http),
):
    session = _session(session_id, jobs)
    if session.status != "confirmed" or not session.confirmed_draft:
        raise HTTPException(status_code=409, detail="Confirm the timeline details first.")
    for job_id in session.generation_jobs:
        existing = jobs.get_job(job_id)
        if existing and existing.status in {"queued", "running"}:
            raise HTTPException(status_code=409, detail="A generation job is already running.")
    _require_llm(settings, "create")
    job = jobs.new_job(session)
    job.task = asyncio.create_task(
        _run_generation(job=job, session=session, settings=settings, http=http)
    )
    return {"job_id": job.id, "job": job.view()}


# ---------------------------------------------------------------------------
# Generation jobs


@app.get("/api/jobs/{job_id}")
def get_generation_job(
    job_id: str,
    jobs: JobManager = Depends(get_jobs),
):
    return _job(job_id, jobs).view()


@app.post("/api/jobs/{job_id}/cancel")
def cancel_generation_job(
    job_id: str,
    jobs: JobManager = Depends(get_jobs),
):
    job = _job(job_id, jobs)
    if job.task is not None and not job.task.done():
        job.task.cancel()
        job.status = "cancelled"
        job.phase = "cancelled"
        job.error = "Cancelled."
        job.finished_at = utc_now()
    return job.view()


@app.delete("/api/jobs/{job_id}", status_code=204)
def delete_generation_job(
    job_id: str,
    jobs: JobManager = Depends(get_jobs),
):
    if not jobs.discard_job(job_id):
        raise HTTPException(status_code=404, detail="Generation job not found.")
    return Response(status_code=204)


@app.post("/api/timelines", status_code=201)
def save_generated_timeline(
    payload: TimelineSaveRequest,
    jobs: JobManager = Depends(get_jobs),
    store: TimelineStore = Depends(get_store),
):
    job = _job(payload.job_id, jobs)
    if job.saved_timeline_id:
        return store.get_meta(job.saved_timeline_id).model_dump(mode="json")
    if job.status != "done" or job.result is None:
        raise HTTPException(status_code=409, detail="Only a completed generation can be saved.")
    session = jobs.get_session(job.session_id)
    if session is None or not session.confirmed_draft:
        raise HTTPException(status_code=409, detail="The confirmed brief is no longer available.")
    bounds = Bounds.model_validate(session.confirmed_draft.get("bounds"))
    content = TimelineContent.model_validate(job.result)

    calls: list[dict] = []
    for call in session.calls:
        item = dict(call)
        item["phase"] = item.get("phase", "gather")
        calls.append(item)
    for job_id in session.generation_jobs:
        attempt = jobs.get_job(job_id)
        if attempt is None:
            continue
        for call in attempt.calls:
            item = dict(call)
            item["job_id"] = job_id
            item["saved"] = job_id == job.id
            calls.append(item)

    now = utc_now()
    meta = TimelineMeta(
        id=new_id(),
        name=payload.name,
        description=payload.description,
        bounds=bounds,
        counts=Counts(),
        created_at=now,
        updated_at=now,
    )
    history = TimelineLLM(calls=calls, totals=sum_usage(calls))
    saved = store.save(meta, content, history)
    job.saved_timeline_id = saved.id
    return saved.model_dump(mode="json")

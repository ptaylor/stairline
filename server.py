"""StairLíne's local FastAPI server.

The server is the only place the OpenRouter key is touched. It serves the
vanilla front end, validates the HTTP boundary, and stores timelines as atomic
JSON directories. It binds localhost by default; there is no authentication, so
it is not a LAN service.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import config
from models import HealthResponse, Settings, SettingsResponse, TimelinePatch, TimelineSort
from storage import (
    StorageError,
    TimelineCorrupt,
    TimelineExists,
    TimelineNotFound,
    TimelineStore,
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
async def lifespan(_app: FastAPI):
    config.ensure_dirs()
    config.seed_settings()
    yield


app = FastAPI(title="StairLíne", version=APP_VERSION, lifespan=lifespan)


def get_store() -> TimelineStore:
    return TimelineStore(config.timelines_dir())


def get_settings() -> Settings:
    return config.load_settings()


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
    if request.url.path == "/" or request.url.path.startswith("/api/"):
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
    return HealthResponse(
        version=APP_VERSION,
        configured=config.is_configured(settings),
        key_configured=config.key_configured(),
        gather_model=settings.gather.model,
        create_model=settings.create.model,
    )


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
    )


@app.put("/api/settings", response_model=SettingsResponse)
def write_settings(payload: Settings) -> SettingsResponse:
    saved = config.save_settings(payload)
    return SettingsResponse(
        settings=saved,
        configured=config.is_configured(saved),
        key_configured=config.key_configured(),
    )

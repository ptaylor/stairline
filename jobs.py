"""In-memory gather sessions and generation jobs.

Nothing here is persisted. A timeline is written only after the user reviews a
completed job and presses Save. A server restart therefore loses an unsaved
draft or job; that is documented in the README.
"""

from __future__ import annotations

import asyncio
import secrets
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

SESSION_TTL = timedelta(hours=6)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


@dataclass
class GatherSession:
    id: str
    model: str
    created_at: str
    status: str = "new"
    messages: list[dict] = field(default_factory=list)
    draft: dict = field(default_factory=dict)
    ready: bool = False
    warnings: list[str] = field(default_factory=list)
    calls: list[dict] = field(default_factory=list)
    turns: int = 0
    confirmed_draft: dict | None = None
    task: asyncio.Task | None = None
    generation_jobs: list[str] = field(default_factory=list)
    error: str | None = None

    def view(self) -> dict:
        return {
            "id": self.id,
            "status": self.status,
            "model": self.model,
            "created_at": self.created_at,
            "messages": self.messages,
            "draft": self.draft,
            "ready": self.ready,
            "warnings": self.warnings,
            "turns": self.turns,
            "confirmed_draft": self.confirmed_draft,
            "generation_jobs": self.generation_jobs,
            "error": self.error,
        }


@dataclass
class GenerationJob:
    id: str
    session_id: str
    created_at: str
    status: str = "queued"
    phase: str = "queued"
    started_at: str | None = None
    finished_at: str | None = None
    warnings: list[str] = field(default_factory=list)
    error: str | None = None
    result: dict | None = None
    calls: list[dict] = field(default_factory=list)
    saved_timeline_id: str | None = None
    task: asyncio.Task | None = None

    def view(self) -> dict:
        elapsed = None
        if self.started_at:
            try:
                start = datetime.fromisoformat(self.started_at.replace("Z", "+00:00"))
                end = (
                    datetime.fromisoformat(self.finished_at.replace("Z", "+00:00"))
                    if self.finished_at
                    else datetime.now(timezone.utc)
                )
                elapsed = max(0.0, round((end - start).total_seconds(), 1))
            except ValueError:
                elapsed = None
        return {
            "id": self.id,
            "session_id": self.session_id,
            "status": self.status,
            "phase": self.phase,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "elapsed_seconds": elapsed,
            "warnings": self.warnings,
            "error": self.error,
            "result": self.result if self.status == "done" else None,
            "saved_timeline_id": self.saved_timeline_id,
        }


class JobManager:
    def __init__(self) -> None:
        self.sessions: dict[str, GatherSession] = {}
        self.jobs: dict[str, GenerationJob] = {}

    def cleanup(self) -> None:
        cutoff = datetime.now(timezone.utc) - SESSION_TTL
        for bucket, values in ((self.sessions, self.sessions.values()), (self.jobs, self.jobs.values())):
            for item in list(values):
                try:
                    created = datetime.fromisoformat(item.created_at.replace("Z", "+00:00"))
                except ValueError:
                    continue
                if created < cutoff:
                    task = getattr(item, "task", None)
                    if task is not None and not task.done():
                        task.cancel()
                    bucket.pop(item.id, None)

    def new_session(self, *, model: str, name: str, description: str) -> GatherSession:
        self.cleanup()
        session = GatherSession(
            id=_new_id("gs"),
            model=model,
            created_at=_now(),
            messages=[
                {
                    "role": "user",
                    "text": f"{name}\n\n{description}",
                    "at": _now(),
                }
            ],
            draft={"name": name, "description": description, "bounds": None},
        )
        self.sessions[session.id] = session
        return session

    def get_session(self, session_id: str) -> GatherSession | None:
        return self.sessions.get(session_id)

    def discard_session(self, session_id: str) -> bool:
        session = self.sessions.pop(session_id, None)
        if session is None:
            return False
        if session.task is not None and not session.task.done():
            session.task.cancel()
        for job_id in session.generation_jobs:
            self.discard_job(job_id)
        return True

    def new_job(self, session: GatherSession) -> GenerationJob:
        self.cleanup()
        job = GenerationJob(
            id=_new_id("job"),
            session_id=session.id,
            created_at=_now(),
        )
        self.jobs[job.id] = job
        session.generation_jobs.append(job.id)
        return job

    def get_job(self, job_id: str) -> GenerationJob | None:
        return self.jobs.get(job_id)

    def discard_job(self, job_id: str) -> bool:
        job = self.jobs.pop(job_id, None)
        if job is None:
            return False
        if job.task is not None and not job.task.done():
            job.task.cancel()
        return True

    async def close(self) -> None:
        for session in self.sessions.values():
            if session.task is not None and not session.task.done():
                session.task.cancel()
        for job in self.jobs.values():
            if job.task is not None and not job.task.done():
                job.task.cancel()
                try:
                    await job.task
                except (asyncio.CancelledError, Exception):
                    pass
        self.sessions.clear()
        self.jobs.clear()

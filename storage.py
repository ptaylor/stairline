"""Atomic JSON storage for timelines.

Each timeline is one directory:

    <id>/meta.json      small summary read by the list screen
    <id>/content.json   tracks, groups and events
    <id>/llm.json       every LLM call used to make it

A new timeline is written to a temporary sibling directory and renamed into
place, so a crash cannot expose a half-written content file with a new summary.
Edits to name/description rewrite only meta.json atomically. Ids are validated
before they become paths.
"""

from __future__ import annotations

import json
import logging
import os
import re
import secrets
import shutil
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path

from dates import date_in_bounds
from models import (
    Bounds,
    Counts,
    TimelineContent,
    TimelineLLM,
    TimelineMeta,
)

log = logging.getLogger("stairline.storage")

ID_RE = re.compile(r"^[0-9a-f]{16}$")
_WRITE_LOCK = threading.RLock()


class StorageError(Exception):
    """Base class for storage failures the API can translate."""


class TimelineNotFound(StorageError):
    pass


class TimelineCorrupt(StorageError):
    pass


class TimelineExists(StorageError):
    pass


def utc_now() -> str:
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def new_id() -> str:
    return secrets.token_hex(8)


def validate_id(timeline_id: str) -> str:
    if not isinstance(timeline_id, str) or not ID_RE.fullmatch(timeline_id):
        raise TimelineNotFound("timeline not found")
    return timeline_id


def _write_json(path: Path, payload: dict) -> None:
    with path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
        handle.flush()
        os.fsync(handle.fileno())


def _write_json_atomic(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _read_json(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise TimelineNotFound("timeline not found") from exc
    except (OSError, ValueError) as exc:
        raise TimelineCorrupt(f"could not read {path.name}") from exc
    if not isinstance(data, dict):
        raise TimelineCorrupt(f"{path.name} does not contain an object")
    return data


def counts_for(content: TimelineContent, bounds: Bounds) -> Counts:
    undated = 0
    outside = 0
    unreferenced = 0
    for event in content.events:
        if event.source is None:
            unreferenced += 1
        if event.start is None or event.start.precision == "unknown":
            undated += 1
            continue
        inside = date_in_bounds(event.start, bounds.start_year, bounds.end_year)
        if event.end is not None:
            end_inside = date_in_bounds(event.end, bounds.start_year, bounds.end_year)
            if inside is not None and end_inside is not None:
                inside = inside and end_inside
        if inside is False:
            outside += 1
    return Counts(
        tracks=len(content.tracks),
        events=len(content.events),
        undated=undated,
        outside_bounds=outside,
        unreferenced=unreferenced,
    )


class TimelineStore:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)

    # -- paths ---------------------------------------------------------

    def _dir(self, timeline_id: str) -> Path:
        validate_id(timeline_id)
        return self.root / timeline_id

    # -- reading -------------------------------------------------------

    def list_summaries(self, sort: str = "updated", query: str = "") -> list[dict]:
        query_folded = query.strip().casefold()
        rows: list[TimelineMeta] = []
        for entry in self.root.iterdir():
            if not entry.is_dir() or not ID_RE.fullmatch(entry.name):
                continue
            meta_file = entry / "meta.json"
            if not meta_file.exists():
                continue
            try:
                meta = TimelineMeta.model_validate(_read_json(meta_file))
            except (StorageError, ValueError) as exc:
                log.warning("Skipping corrupt timeline %s: %s", entry.name, exc)
                continue
            if query_folded:
                haystack = f"{meta.name}\n{meta.description}".casefold()
                if query_folded not in haystack:
                    continue
            rows.append(meta)

        if sort == "name":
            rows.sort(key=lambda row: (row.name.casefold(), row.updated_at))
        elif sort == "created":
            rows.sort(key=lambda row: row.created_at, reverse=True)
        else:
            rows.sort(key=lambda row: row.updated_at, reverse=True)
        return [row.model_dump(mode="json") for row in rows]

    def get_meta(self, timeline_id: str) -> TimelineMeta:
        path = self._dir(timeline_id) / "meta.json"
        try:
            return TimelineMeta.model_validate(_read_json(path))
        except ValueError as exc:
            raise TimelineCorrupt("timeline metadata is invalid") from exc

    def get_content(self, timeline_id: str) -> TimelineContent:
        path = self._dir(timeline_id) / "content.json"
        try:
            return TimelineContent.model_validate(_read_json(path))
        except ValueError as exc:
            raise TimelineCorrupt("timeline content is invalid") from exc

    def get(self, timeline_id: str) -> tuple[TimelineMeta, TimelineContent]:
        return self.get_meta(timeline_id), self.get_content(timeline_id)

    def get_llm(self, timeline_id: str) -> TimelineLLM:
        path = self._dir(timeline_id) / "llm.json"
        if not path.exists():
            return TimelineLLM()
        try:
            return TimelineLLM.model_validate(_read_json(path))
        except ValueError as exc:
            raise TimelineCorrupt("timeline metadata is invalid") from exc

    def exists(self, timeline_id: str) -> bool:
        try:
            return self._dir(timeline_id).is_dir()
        except StorageError:
            return False

    # -- writing -------------------------------------------------------

    def save(
        self,
        meta: TimelineMeta,
        content: TimelineContent,
        llm: TimelineLLM | None = None,
    ) -> TimelineMeta:
        """Write a new timeline directory atomically."""
        content = TimelineContent.model_validate(content.model_dump(mode="json"))
        counts = counts_for(content, meta.bounds)
        meta = meta.model_copy(update={"counts": counts})
        meta = TimelineMeta.model_validate(meta.model_dump(mode="json"))
        llm = TimelineLLM.model_validate((llm or TimelineLLM()).model_dump(mode="json"))

        with _WRITE_LOCK:
            target = self._dir(meta.id)
            if target.exists():
                raise TimelineExists("timeline already exists")
            temp = Path(tempfile.mkdtemp(prefix=f".tmp-{meta.id}-", dir=self.root))
            try:
                _write_json(temp / "meta.json", meta.model_dump(mode="json"))
                _write_json(temp / "content.json", content.model_dump(mode="json"))
                _write_json(temp / "llm.json", llm.model_dump(mode="json"))
                os.replace(temp, target)
            except Exception:
                shutil.rmtree(temp, ignore_errors=True)
                raise
        return meta

    def update_meta(
        self,
        timeline_id: str,
        *,
        name: str | None = None,
        description: str | None = None,
        updated_at: str | None = None,
    ) -> TimelineMeta:
        with _WRITE_LOCK:
            meta = self.get_meta(timeline_id)
            patch: dict = {"updated_at": updated_at or utc_now()}
            if name is not None:
                patch["name"] = name
            if description is not None:
                patch["description"] = description
            updated = meta.model_copy(update=patch)
            updated = TimelineMeta.model_validate(updated.model_dump(mode="json"))
            _write_json_atomic(self._dir(timeline_id) / "meta.json", updated.model_dump(mode="json"))
            return updated

    def delete(self, timeline_id: str) -> None:
        with _WRITE_LOCK:
            target = self._dir(timeline_id)
            if not target.is_dir():
                raise TimelineNotFound("timeline not found")
            shutil.rmtree(target)

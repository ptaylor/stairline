"""Pydantic models for StairLíne's HTTP boundary and stored data.

The LLM's output is untrusted nested JSON. Everything that reaches storage or
the browser is validated here first. Request models use ``extra="forbid"`` so a
client cannot smuggle in timebounds, content or settings the endpoint does not
accept.
"""

from __future__ import annotations

import re
from typing import Annotated, Any, Literal
from urllib.parse import urlparse

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from dates import HistoricalDate, date_range, validate_bounds
from model_catalogue import DEFAULT_CREATE_MODEL, DEFAULT_GATHER_MODEL

NonEmptyName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
NonEmptyDescription = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
OptionalDescription = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]

CATEGORY_COLORS = ("gold", "terracotta", "blue", "sage", "ink")
Effort = Literal["", "none", "minimal", "low", "medium", "high"]
TimelineSort = Literal["updated", "created", "name"]

TIMELINE_ID = re.compile(r"^[0-9a-f]{16}$")


class Bounds(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    start_year: int
    end_year: int

    @model_validator(mode="after")
    def _check_bounds(self) -> "Bounds":
        validate_bounds(self.start_year, self.end_year)
        return self


class Source(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    label: str | None = Field(default=None, max_length=160)
    url: str = Field(min_length=1, max_length=2000)

    @field_validator("label", mode="before")
    @classmethod
    def _clean_label(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("url")
    @classmethod
    def _safe_url(cls, value: str) -> str:
        parsed = urlparse(value.strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("a source URL must be an http or https URL")
        return value.strip()


class Track(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=40)
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    description: str | None = Field(default=None, max_length=400)
    group_id: str | None = Field(default=None, max_length=40)
    order: int = Field(default=0, ge=-10_000, le=10_000)
    color: Literal["gold", "terracotta", "blue", "sage", "ink"] = "gold"
    start: HistoricalDate | None = None
    end: HistoricalDate | None = None

    @field_validator("description", mode="before")
    @classmethod
    def _clean_description(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @model_validator(mode="after")
    def _check_span(self) -> "Track":
        if self.end is None:
            return self
        if self.start is None or self.start.precision == "unknown":
            raise ValueError("a track with an end needs a dated start")
        if self.end.precision == "unknown":
            raise ValueError("a track's end cannot be unknown")
        start = date_range(self.start)
        end = date_range(self.end)
        if start is None or end is None or end[0] < start[0]:
            raise ValueError("a track's end must not precede its start")
        return self


class Group(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=40)
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    description: str | None = Field(default=None, max_length=300)

    @field_validator("description", mode="before")
    @classmethod
    def _clean_description(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value


class Event(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=40)
    track_id: str = Field(min_length=1, max_length=40)
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    description: str | None = Field(default=None, max_length=600)
    start: HistoricalDate | None = None
    end: HistoricalDate | None = None
    importance: int = Field(default=3, ge=1, le=5)
    # Generated timelines should carry a reference here; stored/legacy data may not.
    source: Source | None = None
    tags: list[str] = Field(default_factory=list, max_length=6)

    @field_validator("description", mode="before")
    @classmethod
    def _clean_description(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        for tag in value:
            item = str(tag).strip()
            if not item:
                continue
            item = item[:40]
            if item not in cleaned:
                cleaned.append(item)
        return cleaned[:6]

    @model_validator(mode="after")
    def _check_span(self) -> "Event":
        if self.end is None:
            return self
        if self.start is None or self.start.precision == "unknown":
            raise ValueError("an event with an end needs a dated start")
        if self.end.precision == "unknown":
            raise ValueError("an event's end cannot be unknown")
        start = date_range(self.start)
        end = date_range(self.end)
        if start is None or end is None or end[0] < start[0]:
            raise ValueError("an event's end must not precede its start")
        return self


class Link(BaseModel):
    """A merge or split relationship between two tracks at a date.

    ``merge``: the ``from_track`` ends into the ``to_track`` (B is acquired by A).
    ``split``: the ``from_track`` gives rise to the ``to_track`` (A is split out
    of C). The direction is always from the ending/newly-created side toward the
    continuing side.
    """

    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=40)
    type: Literal["merge", "split"]
    from_track: str = Field(min_length=1, max_length=40)
    to_track: str = Field(min_length=1, max_length=40)
    date: HistoricalDate
    label: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=600)
    source: Source | None = None

    @field_validator("label", "description", mode="before")
    @classmethod
    def _clean_text(cls, value: Any) -> Any:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @model_validator(mode="after")
    def _check_link(self) -> "Link":
        if self.from_track == self.to_track:
            raise ValueError("a link must connect two different tracks")
        if date_range(self.date) is None:
            raise ValueError("a link needs a usable date")
        return self


class Counts(BaseModel):
    model_config = ConfigDict(extra="ignore")

    tracks: int = Field(default=0, ge=0)
    events: int = Field(default=0, ge=0)
    undated: int = Field(default=0, ge=0)
    outside_bounds: int = Field(default=0, ge=0)
    unreferenced: int = Field(default=0, ge=0)


class TimelineContent(BaseModel):
    model_config = ConfigDict(extra="ignore")

    format: Literal["stairline.timeline/1"] = "stairline.timeline/1"
    tracks: list[Track] = Field(default_factory=list, max_length=500)
    groups: list[Group] = Field(default_factory=list, max_length=200)
    events: list[Event] = Field(default_factory=list, max_length=5000)
    links: list[Link] = Field(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def _check_references(self) -> "TimelineContent":
        track_ids = [track.id for track in self.tracks]
        group_ids = {group.id for group in self.groups}
        event_ids = [event.id for event in self.events]
        link_ids = [link.id for link in self.links]
        if len(track_ids) != len(set(track_ids)):
            raise ValueError("track ids must be unique")
        if len(event_ids) != len(set(event_ids)):
            raise ValueError("event ids must be unique")
        if len(link_ids) != len(set(link_ids)):
            raise ValueError("link ids must be unique")
        if len(group_ids) != len(self.groups):
            raise ValueError("group ids must be unique")
        known_tracks = set(track_ids)
        for track in self.tracks:
            if track.group_id and track.group_id not in group_ids:
                raise ValueError(f"track {track.id!r} references an unknown group")
        for event in self.events:
            if event.track_id not in known_tracks:
                raise ValueError(f"event {event.id!r} references an unknown track")
        for link in self.links:
            if link.from_track not in known_tracks or link.to_track not in known_tracks:
                raise ValueError(f"link {link.id!r} references an unknown track")
        return self


class TimelineMeta(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(pattern=TIMELINE_ID.pattern)
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    bounds: Bounds
    counts: Counts = Field(default_factory=Counts)
    created_at: str
    updated_at: str
    version: int = Field(default=1, ge=1)


class TimelineLLM(BaseModel):
    """The persisted LLM history for one timeline.

    ``calls`` is the full record: prompt messages, raw output, model, effort,
    parameters, timings, usage and cost. The schema is intentionally loose so a
    provider's extra metadata can be retained without pretending to understand
    it.
    """

    model_config = ConfigDict(extra="ignore")

    format: Literal["stairline.llm/1"] = "stairline.llm/1"
    calls: list[dict[str, Any]] = Field(default_factory=list)
    totals: dict[str, Any] = Field(default_factory=dict)


class TimelinePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: NonEmptyName | None = None
    description: OptionalDescription | None = None

    @model_validator(mode="after")
    def _at_least_one(self) -> "TimelinePatch":
        if self.name is None and self.description is None:
            raise ValueError("provide a name or a description")
        return self


class TimelineSaveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_id: str = Field(min_length=1, max_length=80)
    name: NonEmptyName
    description: NonEmptyDescription


class GatherStart(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: NonEmptyName
    description: NonEmptyDescription


class GatherDraftUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: NonEmptyName | None = None
    description: OptionalDescription | None = None
    bounds: Bounds | None = None

    @model_validator(mode="after")
    def _at_least_one(self) -> "GatherDraftUpdate":
        if self.name is None and self.description is None and self.bounds is None:
            raise ValueError("provide a name, description or bounds")
        return self


class GatherMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class GatherConfirm(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: NonEmptyName
    description: NonEmptyDescription
    bounds: Bounds


class PhaseSettings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    model: str = Field(default="", max_length=200)
    effort: Effort = "medium"
    temperature: float = Field(default=0.2, ge=0, le=1.5)
    max_tokens: int = Field(default=2000, ge=100, le=100_000)
    timeout_seconds: int = Field(default=45, ge=5, le=600)

    @field_validator("model", mode="before")
    @classmethod
    def _clean_model(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value


class GatherSettings(PhaseSettings):
    model: str = Field(default=DEFAULT_GATHER_MODEL, max_length=200)
    max_tokens: int = Field(default=2000, ge=100, le=20_000)
    timeout_seconds: int = Field(default=45, ge=5, le=90)


class CreateSettings(PhaseSettings):
    model: str = Field(default=DEFAULT_CREATE_MODEL, max_length=200)
    max_tokens: int = Field(default=48_000, ge=100, le=100_000)
    timeout_seconds: int = Field(default=300, ge=5, le=600)


class Limits(BaseModel):
    model_config = ConfigDict(extra="ignore")

    max_tracks: int = Field(default=500, ge=1, le=1000)
    max_events: int = Field(default=5000, ge=1, le=20_000)
    max_generated_events: int = Field(default=300, ge=1, le=5000)


class PromptOverrides(BaseModel):
    model_config = ConfigDict(extra="ignore")

    gather: str | None = Field(default=None, max_length=100_000)
    create: str | None = Field(default=None, max_length=100_000)
    style: str | None = Field(default=None, max_length=50_000)


class Settings(BaseModel):
    model_config = ConfigDict(extra="ignore")

    version: int = Field(default=1, ge=1)
    gather: GatherSettings = Field(default_factory=GatherSettings)
    create: CreateSettings = Field(default_factory=CreateSettings)
    limits: Limits = Field(default_factory=Limits)
    prompts: PromptOverrides = Field(default_factory=PromptOverrides)

    @property
    def models_configured(self) -> bool:
        return bool(self.gather.model.strip() and self.create.model.strip())


class SettingsResponse(BaseModel):
    settings: Settings
    configured: bool
    key_configured: bool
    demo: bool = False


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    version: str
    configured: bool
    key_configured: bool
    gather_model: str
    create_model: str
    demo: bool = False

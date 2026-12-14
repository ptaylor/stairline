"""OpenRouter client and validation of the untrusted model replies.

The provider is called with httpx directly. Every call produces a metadata
record (messages, raw output, model, usage, cost, timings) whether it succeeds
or fails; the server stores those records with the timeline. Tests use
httpx.MockTransport and never touch the network.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from datetime import datetime, timezone
from typing import Any

import httpx
from pydantic import ValidationError

from dates import HistoricalDate, date_in_bounds, date_range, format_date
from models import (
    Bounds,
    Event,
    Group,
    Link,
    Source,
    TimelineContent,
    Track,
)

OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"
COLORS = ("gold", "terracotta", "blue", "sage", "ink")
MAX_GATHER_TURNS = 4

# Repair a missing track lifespan only when the model itself supplied a clearly
# labelled birth or death event on that track. The titles are deliberately
# narrow ("Born…", "Baptised…", "Died…", "Dies in…") so a work title such as
# "Dies Irae" or "The Death of the Heart" cannot become a death date.
_BIRTH_TITLE = re.compile(r"^(born\b|baptised\b|baptized\b)", re.IGNORECASE)
_DEATH_TITLE = re.compile(r"^(died\b|dies in\b)", re.IGNORECASE)


class LLMError(Exception):
    def __init__(
        self,
        message: str,
        *,
        status_code: int = 502,
        records: list[dict] | None = None,
        retryable: bool = False,
    ):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.records = records or []
        self.retryable = retryable


class TimelineValidationError(Exception):
    pass


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _as_int(value: Any, maximum: int = 1_000_000_000) -> int | None:
    if isinstance(value, bool):
        return None
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if 0 <= number <= maximum else None


def _as_float(value: Any, maximum: float = 1000.0) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number < 0 or number > maximum:  # NaN or out of range
        return None
    return number


def extract_usage(body: dict) -> dict:
    usage = body.get("usage") if isinstance(body, dict) else None
    usage = usage if isinstance(usage, dict) else {}
    prompt = _as_int(usage.get("prompt_tokens"))
    completion = _as_int(usage.get("completion_tokens"))
    total = _as_int(usage.get("total_tokens"))
    if total is None and prompt is not None and completion is not None:
        total = prompt + completion
    result = {
        "prompt_tokens": prompt,
        "completion_tokens": completion,
        "reasoning_tokens": _as_int(
            (usage.get("completion_tokens_details") or {}).get("reasoning_tokens")
        ),
        "cached_tokens": _as_int(
            (usage.get("prompt_tokens_details") or {}).get("cached_tokens")
        ),
        "total_tokens": total,
        "cost": _as_float(usage.get("cost")),
        "prompt_cost": _as_float(
            (usage.get("cost_details") or {}).get("upstream_inference_prompt_cost")
        ),
        "completion_cost": _as_float(
            (usage.get("cost_details") or {}).get("upstream_inference_completions_cost")
        ),
    }
    return result


def _content_text(body: dict) -> str:
    try:
        message = body["choices"][0]["message"]
        content = message.get("content")
    except (KeyError, IndexError, TypeError):
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for part in content:
            if isinstance(part, dict) and isinstance(part.get("text"), str):
                parts.append(part["text"])
        return "\n".join(parts)
    if isinstance(content, dict) and isinstance(content.get("text"), str):
        return content["text"]
    return ""


def _parse_json_text(text: str) -> dict | None:
    value = (text or "").strip()
    if not value:
        return None
    value = re.sub(r"^```(?:json)?\s*", "", value, flags=re.IGNORECASE)
    value = re.sub(r"\s*```$", "", value)
    try:
        data = json.loads(value)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        pass
    start = value.find("{")
    end = value.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        data = json.loads(value[start : end + 1])
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _error_message(body: Any) -> str:
    if isinstance(body, dict):
        error = body.get("error")
        if isinstance(error, dict):
            return str(error.get("message") or error)
        if error:
            return str(error)
        if body.get("message"):
            return str(body["message"])
    return "The model provider returned an error."


def _finish_record(record: dict, start: float, *, error: str | None = None) -> None:
    record["finished_at"] = utc_now()
    record["duration_seconds"] = round(time.perf_counter() - start, 3)
    record["status"] = "error" if error else "ok"
    record["error"] = error


class LLMClient:
    def __init__(
        self,
        http: httpx.AsyncClient,
        api_key: str,
        endpoint: str = OPENROUTER_ENDPOINT,
    ):
        self.http = http
        self.api_key = api_key
        self.endpoint = endpoint

    async def call(
        self,
        *,
        phase: str,
        settings: Any,
        messages: list[dict],
        attempt: int = 1,
    ) -> tuple[dict, dict]:
        started_at = utc_now()
        start = time.perf_counter()
        parameters = {
            "temperature": settings.temperature,
            "max_tokens": settings.max_tokens,
        }
        if settings.effort:
            parameters["reasoning"] = {"effort": settings.effort}
        record = {
            "phase": phase,
            "attempt": attempt,
            "endpoint": self.endpoint,
            "started_at": started_at,
            "finished_at": None,
            "duration_seconds": None,
            "status": "running",
            "request": {
                "model": settings.model,
                "parameters": parameters,
                "messages": messages,
            },
            "response": {},
            "usage": {},
            "warnings": [],
            "error": None,
        }
        payload = {
            "model": settings.model,
            "messages": messages,
            "temperature": settings.temperature,
            "max_tokens": settings.max_tokens,
            "response_format": {"type": "json_object"},
        }
        if settings.effort:
            payload["reasoning"] = {"effort": settings.effort}
        headers = {"X-Title": "Stairline"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        try:
            response = await self.http.post(
                self.endpoint,
                headers=headers,
                json=payload,
                timeout=settings.timeout_seconds,
            )
        except httpx.TimeoutException:
            message = "The model did not answer before the timeout."
            _finish_record(record, start, error=message)
            raise LLMError(message, status_code=504, records=[record], retryable=True)
        except httpx.HTTPError as exc:
            message = f"The model provider could not be reached: {exc}."
            _finish_record(record, start, error=message)
            raise LLMError(message, status_code=502, records=[record], retryable=True)

        raw_text = response.text or ""
        record["response"]["status_code"] = response.status_code
        record["response"]["raw_text"] = raw_text
        try:
            body = response.json()
        except ValueError:
            body = None

        if response.status_code != 200:
            message = _error_message(body) if body is not None else f"HTTP {response.status_code}."
            _finish_record(record, start, error=message)
            raise LLMError(
                message,
                status_code=502,
                records=[record],
                retryable=response.status_code >= 500 or response.status_code == 429,
            )

        if not isinstance(body, dict):
            message = "The model returned a non-JSON answer."
            _finish_record(record, start, error=message)
            raise LLMError(message, status_code=502, records=[record], retryable=True)

        record["usage"] = extract_usage(body)
        record["response"].update(
            {
                "response_id": body.get("id"),
                "model": body.get("model"),
                "provider": body.get("provider"),
            }
        )

        if body.get("error"):
            message = _error_message(body)
            _finish_record(record, start, error=message)
            raise LLMError(message, status_code=502, records=[record])

        try:
            choice = body["choices"][0]
        except (KeyError, IndexError, TypeError):
            message = "The model's answer had no choices."
            _finish_record(record, start, error=message)
            raise LLMError(message, status_code=502, records=[record], retryable=True)

        finish_reason = choice.get("finish_reason")
        record["response"]["finish_reason"] = finish_reason
        text = _content_text(body)
        if finish_reason == "length":
            message = "The model's answer was cut short by the token limit."
            _finish_record(record, start, error=message)
            raise LLMError(message, status_code=502, records=[record])

        data = _parse_json_text(text)
        if data is None:
            message = "The model did not return a usable JSON object."
            _finish_record(record, start, error=message)
            raise LLMError(message, status_code=502, records=[record], retryable=True)

        _finish_record(record, start)
        return data, record

    async def call_json(
        self,
        *,
        phase: str,
        settings: Any,
        messages: list[dict],
    ) -> tuple[dict, list[dict]]:
        records: list[dict] = []
        for attempt in (1, 2):
            try:
                data, record = await self.call(
                    phase=phase,
                    settings=settings,
                    messages=messages,
                    attempt=attempt,
                )
                records.append(record)
                return data, records
            except LLMError as exc:
                records.extend(exc.records)
                if exc.retryable and attempt == 1:
                    await asyncio.sleep(0.4)
                    continue
                raise LLMError(
                    exc.message,
                    status_code=exc.status_code,
                    records=records,
                    retryable=False,
                ) from exc
        raise LLMError("The model did not answer.", records=records)


def _format_draft(draft: dict) -> str:
    bounds = draft.get("bounds")
    if bounds:
        bounds_text = f'{bounds.get("start_year")} to {bounds.get("end_year")}'
    else:
        bounds_text = "not set"
    return (
        f'Name: {draft.get("name") or ""}\n'
        f'Description: {draft.get("description") or ""}\n'
        f"Bounds: {bounds_text}"
    )


def build_gather_messages(
    prompts: dict[str, str],
    history: list[dict],
    draft: dict,
) -> list[dict]:
    messages = [{"role": "system", "content": prompts["gather"]}]
    if not history:
        history = [{"role": "user", "text": "Please review this timeline brief."}]
    last_user = -1
    for index, message in enumerate(history):
        if message.get("role") == "user":
            last_user = index
    for index, message in enumerate(history):
        text = str(message.get("text") or "")
        if index == last_user:
            text = f"Current draft:\n{_format_draft(draft)}\n\nUser message:\n{text}"
        messages.append({"role": message.get("role", "user"), "content": text})
    if last_user == -1:
        messages.append(
            {"role": "user", "content": f"Current draft:\n{_format_draft(draft)}"}
        )
    return messages


def _normalise_gather(data: dict, previous: dict) -> tuple[str, list[str], dict, bool, list[str]]:
    warnings: list[str] = []
    reply = data.get("reply")
    reply = reply.strip() if isinstance(reply, str) else ""
    if len(reply) > 4000:
        reply = reply[:4000].rsplit(" ", 1)[0] + "…"
    questions_raw = data.get("questions")
    questions = []
    if isinstance(questions_raw, list):
        for question in questions_raw[:3]:
            if isinstance(question, str) and question.strip():
                questions.append(question.strip()[:500])
    ready = bool(data.get("ready"))

    draft_raw = data.get("draft") if isinstance(data.get("draft"), dict) else {}
    merged = {
        "name": previous.get("name", ""),
        "description": previous.get("description", ""),
        "bounds": previous.get("bounds"),
    }

    name = draft_raw.get("name")
    if isinstance(name, str) and 1 <= len(name.strip()) <= 100:
        merged["name"] = name.strip()
    elif name is not None:
        warnings.append("The suggested name was unusable; kept the previous one.")

    description = draft_raw.get("description")
    if isinstance(description, str) and 1 <= len(description.strip()) <= 1000:
        merged["description"] = description.strip()
    elif description is not None:
        warnings.append("The suggested description was unusable; kept the previous one.")

    bounds_raw = draft_raw.get("bounds")
    if isinstance(bounds_raw, dict):
        try:
            merged["bounds"] = Bounds.model_validate(bounds_raw).model_dump(mode="json")
        except ValidationError:
            warnings.append("The suggested timebounds were invalid; kept the previous ones.")
    elif bounds_raw is not None:
        warnings.append("The suggested timebounds were not usable; kept the previous ones.")
    if ready and not merged["bounds"]:
        warnings.append("The draft is ready but has no timebounds; confirm them before creating.")

    return reply, questions, merged, ready, warnings


async def gather_turn(
    client: LLMClient,
    settings: Any,
    prompts: dict[str, str],
    history: list[dict],
    draft: dict,
) -> tuple[dict, list[dict]]:
    messages = build_gather_messages(prompts, history, draft)
    data, records = await client.call_json(
        phase="gather",
        settings=settings,
        messages=messages,
    )
    reply, questions, merged, ready, warnings = _normalise_gather(data, draft)
    assistant = reply
    if questions:
        assistant = f"{reply}\n\nQuestions:\n" + "\n".join(f"• {q}" for q in questions)
    return {
        "reply": reply,
        "questions": questions,
        "assistant": assistant or "The assistant is ready.",
        "draft": merged,
        "ready": ready,
        "warnings": warnings,
    }, records


def _parse_date(raw: Any, label: str, warnings: list[str]) -> HistoricalDate | None:
    if raw is None or raw == "":
        return None
    value = raw
    if isinstance(raw, (int, float)) or (isinstance(raw, str) and not raw.strip().startswith("{")):
        value = {"year": raw, "precision": "year"}
    try:
        return HistoricalDate.model_validate(value)
    except (ValidationError, ValueError, TypeError):
        warnings.append(f"{label} had an invalid date and was left undated.")
        return None


def _parse_source(raw: Any, warnings: list[str], subject: str = "An event") -> Source | None:
    if raw is None:
        warnings.append(f"{subject} had no reference.")
        return None
    if not isinstance(raw, dict):
        warnings.append(f"{subject} had an unusable reference.")
        return None
    if not raw.get("url"):
        warnings.append(f"{subject}'s reference had no URL.")
        return None
    try:
        return Source.model_validate(raw)
    except (ValidationError, ValueError):
        warnings.append(f"{subject}'s reference URL was invalid and was removed.")
        return None


def _date_span(value: HistoricalDate | None) -> tuple[float, float] | None:
    return date_range(value) if value else None


def normalise_timeline(
    data: dict,
    bounds: Bounds,
    *,
    max_tracks: int,
    max_events: int,
    max_generated_events: int,
) -> tuple[TimelineContent, list[str]]:
    if not isinstance(data, dict):
        raise TimelineValidationError("The model did not return a timeline object.")
    warnings: list[str] = []

    raw_groups = data.get("groups") if isinstance(data.get("groups"), list) else []
    groups: list[Group] = []
    group_map: dict[str, str] = {}
    for index, raw in enumerate(raw_groups):
        if not isinstance(raw, dict):
            continue
        name = raw.get("name") or raw.get("title") or raw.get("label")
        if not isinstance(name, str) or not name.strip():
            continue
        raw_id = str(raw.get("id") or f"g{index + 1}")
        new_id = f"g{len(groups) + 1}"
        try:
            group = Group(
                id=new_id,
                name=name.strip()[:80],
                description=(raw.get("description") or None),
            )
        except ValidationError:
            warnings.append("A group was invalid and was dropped.")
            continue
        groups.append(group)
        group_map[raw_id] = new_id
        group_map[name.strip()] = new_id
    if len(groups) > 200:
        raise TimelineValidationError("The answer contained too many groups.")

    raw_tracks = data.get("tracks") if isinstance(data.get("tracks"), list) else []
    if not raw_tracks:
        raise TimelineValidationError("The model returned no tracks.")
    tracks: list[Track] = []
    track_map: dict[str, str] = {}
    for index, raw in enumerate(raw_tracks):
        if not isinstance(raw, dict):
            continue
        name = raw.get("name") or raw.get("title") or raw.get("label")
        if not isinstance(name, str) or not name.strip():
            warnings.append("A track had no usable name and was dropped.")
            continue
        if len(tracks) >= max_tracks:
            raise TimelineValidationError(
                f"The answer contained more than {max_tracks} tracks; raise the limit in Settings."
            )
        new_id = f"t{len(tracks) + 1}"
        raw_id = str(raw.get("id") or f"t{index + 1}")
        group_raw = raw.get("group_id")
        group_id = group_map.get(str(group_raw)) if group_raw is not None else None
        if group_raw is not None and group_id is None:
            warnings.append(f"Track “{name.strip()}” referenced an unknown group.")
        start = _parse_date(raw.get("start"), f"Track “{name.strip()}”", warnings)
        end = _parse_date(raw.get("end"), f"Track “{name.strip()}”", warnings)
        if start and end:
            start_span = _date_span(start)
            end_span = _date_span(end)
            if start_span and end_span and end_span[0] < start_span[0]:
                end = None
                warnings.append(f"Track “{name.strip()}” ended before it began; the end was dropped.")
        color = raw.get("color") if raw.get("color") in COLORS else COLORS[len(tracks) % len(COLORS)]
        try:
            track = Track(
                id=new_id,
                name=name.strip()[:100],
                description=(raw.get("description") or None),
                group_id=group_id,
                order=len(tracks),
                color=color,
                start=start,
                end=end,
            )
        except ValidationError:
            warnings.append(f"Track “{name.strip()}” was invalid and was dropped.")
            continue
        tracks.append(track)
        track_map[raw_id] = new_id
        track_map[name.strip()] = new_id
    if not tracks:
        raise TimelineValidationError("No track in the answer could be used.")

    raw_events = data.get("events") if isinstance(data.get("events"), list) else []
    if not raw_events:
        raise TimelineValidationError("The model returned no events.")
    if len(raw_events) > max_generated_events:
        raise TimelineValidationError(
            f"The answer contained {len(raw_events)} events; the configured maximum is "
            f"{max_generated_events}. Raise the limit in Settings or try a narrower brief."
        )
    events: list[Event] = []
    for index, raw in enumerate(raw_events):
        if not isinstance(raw, dict):
            continue
        title = raw.get("title") or raw.get("name") or raw.get("label")
        if not isinstance(title, str) or not title.strip():
            warnings.append("An event had no usable title and was dropped.")
            continue
        if len(events) >= max_events:
            raise TimelineValidationError(
                f"The answer contained more than {max_events} events; raise the limit in Settings."
            )
        track_raw = raw.get("track_id")
        track_id = track_map.get(str(track_raw)) if track_raw is not None else None
        if track_id is None and len(tracks) == 1:
            track_id = tracks[0].id
        if track_id is None:
            warnings.append(f"Event “{title.strip()}” referenced an unknown track and was dropped.")
            continue
        start = _parse_date(raw.get("start"), f"Event “{title.strip()}”", warnings)
        end = _parse_date(raw.get("end"), f"Event “{title.strip()}”", warnings) if raw.get("end") else None
        if start and end:
            start_span = _date_span(start)
            end_span = _date_span(end)
            if start_span and end_span and end_span[0] < start_span[0]:
                end = None
                warnings.append(f"Event “{title.strip()}” ended before it began; the end was dropped.")
        if start is None:
            warnings.append(f"Event “{title.strip()}” has no usable date and is undated.")
        source = _parse_source(raw.get("source") or raw.get("reference"), warnings)
        importance = raw.get("importance")
        try:
            importance = int(importance) if importance is not None else 3
        except (TypeError, ValueError):
            importance = 3
        importance = max(1, min(5, importance))
        tags = raw.get("tags") if isinstance(raw.get("tags"), list) else []
        try:
            event = Event(
                id=f"e{len(events) + 1}",
                track_id=track_id,
                title=title.strip()[:160],
                description=(raw.get("description") or None),
                start=start,
                end=end,
                importance=importance,
                source=source,
                tags=tags,
            )
        except ValidationError:
            warnings.append(f"Event “{title.strip()}” was invalid and was dropped.")
            continue
        events.append(event)

    if not events:
        raise TimelineValidationError("No event in the answer could be used.")

    # If the model gave the track a birth/death event but forgot the track
    # lifespan, use the event it already supplied. This draws the expected line
    # without inventing a date.
    for index, track in enumerate(tracks):
        track_events = [event for event in events if event.track_id == track.id]
        if track.start is None:
            birth = next(
                (event for event in track_events if event.start and _BIRTH_TITLE.match(event.title)),
                None,
            )
            if birth is not None:
                tracks[index] = track.model_copy(update={"start": birth.start})
        if tracks[index].end is None and tracks[index].start is not None:
            death = next(
                (event for event in track_events if event.start and _DEATH_TITLE.match(event.title)),
                None,
            )
            if death is not None:
                start_span = _date_span(tracks[index].start)
                end_span = _date_span(death.start)
                if start_span and end_span and end_span[0] >= start_span[0]:
                    tracks[index] = tracks[index].model_copy(update={"end": death.start})

    per_track: dict[str, int] = {}
    for event in events:
        per_track[event.track_id] = per_track.get(event.track_id, 0) + 1
    no_span = [track for track in tracks if track.start is None]
    if no_span:
        warnings.append(
            f"{len(no_span)} of {len(tracks)} tracks have no lifespan dates; "
            "the viewer cannot draw a birth-to-death line for them."
        )
    sparse = [track for track in tracks if per_track.get(track.id, 0) < 2]
    if len(sparse) >= 2:
        warnings.append(
            f"{len(sparse)} tracks have fewer than two events; the timeline may be thin."
        )
    if len(tracks) >= 3 and len(events) < len(tracks) * 2.5:
        warnings.append(
            f"The timeline averages {len(events) / len(tracks):.1f} events per track; "
            "famous figures may be under-filled."
        )

    raw_links = data.get("links") if isinstance(data.get("links"), list) else []
    if len(raw_links) > 1000:
        raise TimelineValidationError("The answer contained more than 1000 merge/split links.")
    links: list[Link] = []
    for index, raw in enumerate(raw_links):
        if not isinstance(raw, dict):
            continue
        kind = str(raw.get("type") or "").strip().lower()
        if kind not in {"merge", "split"}:
            warnings.append("A link had an unknown type and was dropped.")
            continue
        from_raw = raw.get("from_track", raw.get("from"))
        to_raw = raw.get("to_track", raw.get("to"))
        from_id = track_map.get(str(from_raw)) if from_raw is not None else None
        to_id = track_map.get(str(to_raw)) if to_raw is not None else None
        if from_id is None or to_id is None:
            warnings.append("A merge/split link referenced an unknown track and was dropped.")
            continue
        if from_id == to_id:
            warnings.append("A merge/split link joined a track to itself and was dropped.")
            continue
        date = _parse_date(
            raw.get("date") or raw.get("at") or raw.get("start"),
            f"Link {index + 1}",
            warnings,
        )
        if date is None or _date_span(date) is None:
            warnings.append(f"Link {index + 1} had no usable date and was dropped.")
            continue
        label = raw.get("label") or raw.get("title")
        label = label.strip()[:160] if isinstance(label, str) and label.strip() else None
        description = raw.get("description")
        description = (
            description.strip()[:600]
            if isinstance(description, str) and description.strip()
            else None
        )
        source = _parse_source(
            raw.get("source") or raw.get("reference"),
            warnings,
            "A merge/split link",
        )
        try:
            link = Link(
                id=f"l{len(links) + 1}",
                type=kind,
                from_track=from_id,
                to_track=to_id,
                date=date,
                label=label,
                description=description,
                source=source,
            )
        except ValidationError:
            warnings.append("A merge/split link was invalid and was dropped.")
            continue
        links.append(link)

    try:
        content = TimelineContent(
            tracks=tracks,
            groups=groups,
            events=events,
            links=links,
        )
        content = TimelineContent.model_validate(content.model_dump(mode="json"))
    except ValidationError as exc:
        raise TimelineValidationError(f"The timeline did not validate: {exc}") from exc

    undated = sum(1 for event in events if event.start is None or event.start.precision == "unknown")
    outside = 0
    unreferenced = sum(1 for event in events if event.source is None)
    for event in events:
        if event.start is None or event.start.precision == "unknown":
            continue
        inside = date_in_bounds(event.start, bounds.start_year, bounds.end_year)
        if event.end is not None:
            end_inside = date_in_bounds(event.end, bounds.start_year, bounds.end_year)
            if inside is not None and end_inside is not None:
                inside = inside and end_inside
        if inside is False:
            outside += 1
    if unreferenced:
        warnings.append(f"{unreferenced} event(s) have no reference.")
    if undated:
        warnings.append(f"{undated} event(s) are undated and will not be plotted.")
    if outside:
        warnings.append(
            f"{outside} event(s) fall outside the confirmed bounds and are listed but not plotted."
        )
    return content, _dedupe(warnings)


def _dedupe(warnings: list[str]) -> list[str]:
    seen = set()
    result = []
    for warning in warnings:
        if warning not in seen:
            seen.add(warning)
            result.append(warning)
    return result


def build_create_messages(
    prompts: dict[str, str],
    *,
    name: str,
    description: str,
    bounds: Bounds,
    max_events: int,
) -> list[dict]:
    brief = (
        "Confirmed brief:\n"
        f"Name: {name}\n"
        f"Description: {description}\n"
        f"Bounds: start_year {bounds.start_year}, end_year {bounds.end_year} "
        "(negative means BCE; year 0 is invalid)\n"
        f"Current year: {datetime.now(timezone.utc).year}\n"
        f"Maximum events: {max_events}"
    )
    return [
        {"role": "system", "content": prompts["create"]},
        {"role": "user", "content": brief},
    ]


async def create_timeline(
    client: LLMClient,
    settings: Any,
    prompts: dict[str, str],
    *,
    name: str,
    description: str,
    bounds: Bounds,
    max_tracks: int,
    max_events: int,
    max_generated_events: int,
) -> tuple[TimelineContent, list[str], list[dict]]:
    messages = build_create_messages(
        prompts,
        name=name,
        description=description,
        bounds=bounds,
        max_events=max_generated_events,
    )
    data, records = await client.call_json(
        phase="create",
        settings=settings,
        messages=messages,
    )
    try:
        content, warnings = normalise_timeline(
            data,
            bounds,
            max_tracks=max_tracks,
            max_events=max_events,
            max_generated_events=max_generated_events,
        )
    except TimelineValidationError as exc:
        raise LLMError(str(exc), status_code=502, records=records) from exc
    return content, warnings, records


def sum_usage(calls: list[dict]) -> dict:
    keys = ("prompt_tokens", "completion_tokens", "reasoning_tokens", "cached_tokens", "total_tokens")
    totals: dict[str, Any] = {key: 0 for key in keys}
    totals["cost"] = 0.0
    for call in calls:
        usage = call.get("usage") if isinstance(call, dict) else None
        if not isinstance(usage, dict):
            continue
        for key in keys:
            value = usage.get(key)
            if isinstance(value, (int, float)):
                totals[key] += value
        cost = usage.get("cost")
        if isinstance(cost, (int, float)):
            totals["cost"] += cost
    totals["cost"] = round(totals["cost"], 6)
    return totals

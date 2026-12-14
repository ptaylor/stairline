from __future__ import annotations

import asyncio
import json

import httpx
import pytest

from llm import (
    LLMClient,
    LLMError,
    TimelineValidationError,
    _normalise_gather,
    _parse_json_text,
    build_gather_messages,
    extract_usage,
    normalise_timeline,
    sum_usage,
)
from models import Bounds, Settings


def configured_settings() -> Settings:
    return Settings.model_validate(
        {
            "gather": {"model": "gather/model", "effort": "low", "max_tokens": 1000},
            "create": {"model": "create/model", "effort": "medium", "max_tokens": 2000},
        }
    )


def raw_timeline() -> dict:
    return {
        "groups": [{"id": "g1", "name": "Baroque"}],
        "tracks": [
            {
                "id": "t1",
                "name": "J. S. Bach",
                "group_id": "g1",
                "start": {"year": 1685, "precision": "year"},
                "end": {"year": 1750, "precision": "year"},
                "color": "gold",
            }
        ],
        "events": [
            {
                "id": "e1",
                "track_id": "t1",
                "title": "St Matthew Passion",
                "description": "A Passion setting.",
                "start": {"year": 1727, "precision": "year", "certainty": "exact"},
                "importance": 5,
                "source": {"label": "Wikipedia", "url": "https://example.com/passion"},
            }
        ],
    }


def normalise(data: dict, *, max_generated: int = 300):
    return normalise_timeline(
        data,
        Bounds(start_year=1600, end_year=1900),
        max_tracks=500,
        max_events=5000,
        max_generated_events=max_generated,
    )


def test_normalise_valid_timeline_assigns_ids_and_keeps_reference():
    content, warnings = normalise(raw_timeline())
    assert len(content.tracks) == 1
    assert content.tracks[0].id == "t1"
    assert content.tracks[0].group_id == "g1"
    assert content.events[0].id == "e1"
    assert content.events[0].source.url == "https://example.com/passion"
    assert warnings == []


def test_missing_reference_is_kept_and_warned():
    data = raw_timeline()
    data["events"][0].pop("source")
    content, warnings = normalise(data)
    assert content.events[0].source is None
    assert any("no reference" in warning for warning in warnings)


def test_invalid_date_makes_the_event_undated():
    data = raw_timeline()
    data["events"][0]["start"] = {"year": 0, "precision": "year"}
    content, warnings = normalise(data)
    assert content.events[0].start is None
    assert any("undated" in warning for warning in warnings)


def test_out_of_bounds_event_is_warned():
    data = raw_timeline()
    data["events"][0]["start"] = {"year": 2000, "precision": "year"}
    _content, warnings = normalise(data)
    assert any("outside the confirmed bounds" in warning for warning in warnings)


def test_merge_and_split_links_are_normalised_and_validated():
    data = raw_timeline()
    data["tracks"].append(
        {
            "id": "t2",
            "name": "A second company",
            "start": {"year": 1700, "precision": "year"},
            "end": {"year": 1727, "precision": "year"},
        }
    )
    data["links"] = [
        {
            "id": "l1",
            "type": "merge",
            "from_track": "t2",
            "to_track": "t1",
            "date": {"year": 1727, "precision": "year"},
            "label": "Second company absorbed",
            "description": "The second company was absorbed into the first.",
            "source": {"label": "Wikipedia", "url": "https://example.com/merge"},
        },
        {
            "id": "l2",
            "type": "split",
            "from_track": "t1",
            "to_track": "t2",
            "date": {"year": 1727, "precision": "year"},
            "source": {"label": "Wikipedia", "url": "https://example.com/split"},
        },
        {
            "id": "l3",
            "type": "merge",
            "from_track": "missing",
            "to_track": "t1",
            "date": {"year": 1727, "precision": "year"},
        },
        {
            "id": "l4",
            "type": "merge",
            "from_track": "t1",
            "to_track": "t1",
            "date": {"year": 1727, "precision": "year"},
        },
    ]
    content, warnings = normalise(data)
    assert len(content.links) == 2
    assert content.links[0].type == "merge"
    assert content.links[0].from_track == content.tracks[1].id
    assert content.links[0].to_track == content.tracks[0].id
    assert content.links[0].date.year == 1727
    assert content.links[1].type == "split"
    assert any("unknown track" in warning for warning in warnings)
    assert any("itself" in warning for warning in warnings)


def test_track_lifespan_is_recovered_from_birth_and_death_events():
    data = raw_timeline()
    data["tracks"][0].pop("start")
    data["tracks"][0].pop("end")
    data["events"].extend(
        [
            {
                "track_id": "t1",
                "title": "Born in Eisenach",
                "start": {"year": 1685, "precision": "year"},
                "source": {"label": "Wikipedia", "url": "https://example.com/bach"},
            },
            {
                "track_id": "t1",
                "title": "Died in Leipzig",
                "start": {"year": 1750, "precision": "year"},
                "source": {"label": "Wikipedia", "url": "https://example.com/bach"},
            },
        ]
    )
    content, _warnings = normalise(data)
    assert content.tracks[0].start is not None
    assert content.tracks[0].start.year == 1685
    assert content.tracks[0].end is not None
    assert content.tracks[0].end.year == 1750


def test_missing_lifespans_and_thin_tracks_are_warned():
    data = raw_timeline()
    data["tracks"][0].pop("start")
    data["tracks"][0].pop("end")
    data["tracks"].append({"id": "t2", "name": "A second person"})
    _content, warnings = normalise(data)
    assert any("lifespan" in warning for warning in warnings)
    assert any("fewer than two events" in warning for warning in warnings)


def test_too_many_events_is_a_clear_failure():
    data = raw_timeline()
    data["events"] = [
        {
            "track_id": "t1",
            "title": f"Event {index}",
            "start": {"year": 1700 + index, "precision": "year"},
        }
        for index in range(301)
    ]
    with pytest.raises(TimelineValidationError, match="configured maximum"):
        normalise(data, max_generated=300)


def test_parse_json_text_handles_fences_and_surrounding_prose():
    assert _parse_json_text('```json\n{"ok": true}\n```') == {"ok": True}
    assert _parse_json_text('Here you go: {"ok": true} thanks') == {"ok": True}
    assert _parse_json_text("not json") is None


def test_extract_usage_and_totals():
    usage = extract_usage(
        {
            "usage": {
                "prompt_tokens": 10,
                "completion_tokens": 5,
                "total_tokens": 15,
                "cost": 0.001,
                "completion_tokens_details": {"reasoning_tokens": 2},
                "prompt_tokens_details": {"cached_tokens": 3},
            }
        }
    )
    assert usage["total_tokens"] == 15
    assert usage["reasoning_tokens"] == 2
    assert usage["cached_tokens"] == 3
    assert usage["cost"] == 0.001
    missing = extract_usage({})
    assert missing["total_tokens"] is None
    assert missing["cost"] is None
    totals = sum_usage([{"usage": usage}, {"usage": {"total_tokens": 2, "cost": 0.002}}])
    assert totals["total_tokens"] == 17
    assert totals["cost"] == 0.003


def test_gather_normalisation_merges_a_draft_and_reports_questions():
    previous = {"name": "Old", "description": "Old description", "bounds": None}
    reply, questions, draft, ready, warnings = _normalise_gather(
        {
            "reply": "A short question.",
            "questions": ["Which period?"],
            "ready": False,
            "draft": {
                "name": "Classical Music Composers",
                "description": "Composers and their major works.",
                "bounds": {"start_year": 1685, "end_year": 1791},
            },
        },
        previous,
    )
    assert reply == "A short question."
    assert questions == ["Which period?"]
    assert draft["name"] == "Classical Music Composers"
    assert draft["bounds"] == {"start_year": 1685, "end_year": 1791}
    assert ready is False
    assert warnings == []


def test_build_gather_messages_includes_the_current_draft():
    messages = build_gather_messages(
        {"gather": "SYSTEM"},
        [
            {"role": "user", "text": "Initial brief"},
            {"role": "assistant", "text": "Which period?"},
            {"role": "user", "text": "Baroque"},
        ],
        {"name": "Composers", "description": "A timeline", "bounds": None},
    )
    assert messages[0] == {"role": "system", "content": "SYSTEM"}
    assert "Current draft" in messages[-1]["content"]
    assert "Baroque" in messages[-1]["content"]


def test_client_parses_content_and_records_usage():
    async def run():
        async def handler(request):
            assert request.headers["authorization"] == "Bearer test-key"
            return httpx.Response(
                200,
                json={
                    "id": "response-1",
                    "model": "actual/model",
                    "provider": "provider",
                    "choices": [
                        {
                            "message": {"content": json.dumps({"reply": "hi"})},
                            "finish_reason": "stop",
                        }
                    ],
                    "usage": {
                        "prompt_tokens": 10,
                        "completion_tokens": 5,
                        "total_tokens": 15,
                        "cost": 0.001,
                    },
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            client = LLMClient(http, "test-key")
            data, record = await client.call(
                phase="gather",
                settings=configured_settings().gather,
                messages=[{"role": "user", "content": "hello"}],
            )
            assert data == {"reply": "hi"}
            assert record["status"] == "ok"
            assert record["response"]["raw_text"].startswith("{")
            assert record["response"]["model"] == "actual/model"
            assert record["usage"]["total_tokens"] == 15
            assert record["error"] is None

    asyncio.run(run())


def test_client_retries_malformed_json_once():
    async def run():
        calls = {"count": 0}

        async def handler(request):
            calls["count"] += 1
            content = "not json" if calls["count"] == 1 else json.dumps({"ok": True})
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {"message": {"content": content}, "finish_reason": "stop"}
                    ]
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            client = LLMClient(http, "test-key")
            data, records = await client.call_json(
                phase="gather",
                settings=configured_settings().gather,
                messages=[{"role": "user", "content": "hello"}],
            )
            assert data == {"ok": True}
            assert calls["count"] == 2
            assert len(records) == 2
            assert records[0]["status"] == "error"
            assert records[1]["status"] == "ok"

    asyncio.run(run())


def test_error_inside_a_200_is_a_failure():
    async def run():
        async def handler(request):
            return httpx.Response(200, json={"error": {"message": "provider said no"}})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            client = LLMClient(http, "test-key")
            with pytest.raises(LLMError, match="provider said no"):
                await client.call(
                    phase="gather",
                    settings=configured_settings().gather,
                    messages=[{"role": "user", "content": "hello"}],
                )

    asyncio.run(run())

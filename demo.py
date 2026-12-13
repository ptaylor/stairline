"""Deterministic demo mode.

``stairline --demo`` is for trying the interface without a key, without a
network call and without touching real state. The launcher points the XDG
directories at a temporary directory; this module provides a canned gather
reply, a small real timeline and a fake LLM client that produces ordinary call
records, so the full gather → review → save path works offline.

The demo timeline is deliberately tiny and human-checked. It is not a claim
that a model's output is verified.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any

from llm import normalise_timeline, utc_now
from models import Bounds, TimelineContent, TimelineLLM, TimelineMeta
from storage import TimelineStore, new_id

DEMO_BOUNDS = Bounds(start_year=1685, end_year=1830)
DEMO_NAME = "Classical Music Composers"
DEMO_DESCRIPTION = (
    "Bach, Mozart and Beethoven: three composers of the Baroque and Classical "
    "eras, with major works and the cities where they worked."
)

_BACH = "https://en.wikipedia.org/wiki/Johann_Sebastian_Bach"
_MOZART = "https://en.wikipedia.org/wiki/Wolfgang_Amadeus_Mozart"
_BEETHOVEN = "https://en.wikipedia.org/wiki/Ludwig_van_Beethoven"


def demo_create_data() -> dict[str, Any]:
    """A small, factual timeline fixture used by the demo and its tests."""
    return {
        "groups": [{"id": "g1", "name": "Composers"}],
        "tracks": [
            {
                "id": "t1",
                "name": "Johann Sebastian Bach",
                "description": "Composer, organist and kapellmeister.",
                "group_id": "g1",
                "start": {"year": 1685, "precision": "year"},
                "end": {"year": 1750, "precision": "year"},
            },
            {
                "id": "t2",
                "name": "Wolfgang Amadeus Mozart",
                "description": "Composer and pianist.",
                "group_id": "g1",
                "start": {"year": 1756, "precision": "year"},
                "end": {"year": 1791, "precision": "year"},
            },
            {
                "id": "t3",
                "name": "Ludwig van Beethoven",
                "description": "Composer and pianist.",
                "group_id": "g1",
                "start": {"year": 1770, "precision": "year"},
                "end": {"year": 1827, "precision": "year"},
            },
        ],
        "events": [
            {
                "id": "e1",
                "track_id": "t1",
                "title": "Born in Eisenach",
                "description": "Born into a family of musicians in Thuringia.",
                "start": {
                    "year": 1685,
                    "month": 3,
                    "day": 31,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 4,
                "source": {"label": "Wikipedia: J. S. Bach", "url": _BACH},
                "tags": ["birth"],
            },
            {
                "id": "e2",
                "track_id": "t1",
                "title": "St Matthew Passion",
                "description": "Sacred oratorio for soloists, double choir and orchestra.",
                "start": {
                    "year": 1727,
                    "precision": "year",
                    "certainty": "exact",
                },
                "importance": 5,
                "source": {"label": "Wikipedia: St Matthew Passion", "url": "https://en.wikipedia.org/wiki/St_Matthew_Passion"},
                "tags": ["work"],
            },
            {
                "id": "e3",
                "track_id": "t1",
                "title": "Dies in Leipzig",
                "description": "Died in Leipzig after a stroke.",
                "start": {
                    "year": 1750,
                    "month": 7,
                    "day": 28,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 3,
                "source": {"label": "Wikipedia: J. S. Bach", "url": _BACH},
                "tags": ["death"],
            },
            {
                "id": "e4",
                "track_id": "t2",
                "title": "Born in Salzburg",
                "description": "Born in Salzburg, then the capital of the Prince-Archbishopric.",
                "start": {
                    "year": 1756,
                    "month": 1,
                    "day": 27,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 4,
                "source": {"label": "Wikipedia: W. A. Mozart", "url": _MOZART},
                "tags": ["birth"],
            },
            {
                "id": "e5",
                "track_id": "t2",
                "title": "The Marriage of Figaro",
                "description": "Opera buffa in four acts, first performed in Vienna.",
                "start": {
                    "year": 1786,
                    "month": 5,
                    "day": 1,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 5,
                "source": {"label": "Wikipedia: The Marriage of Figaro", "url": "https://en.wikipedia.org/wiki/The_Marriage_of_Figaro"},
                "tags": ["work"],
            },
            {
                "id": "e6",
                "track_id": "t2",
                "title": "Dies in Vienna",
                "description": "Died in Vienna at the age of 35.",
                "start": {
                    "year": 1791,
                    "month": 12,
                    "day": 5,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 3,
                "source": {"label": "Wikipedia: W. A. Mozart", "url": _MOZART},
                "tags": ["death"],
            },
            {
                "id": "e7",
                "track_id": "t3",
                "title": "Baptised in Bonn",
                "description": (
                    "Baptised at St Remigius in Bonn; his birth is usually given "
                    "as the previous day."
                ),
                "start": {
                    "year": 1770,
                    "month": 12,
                    "day": 17,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 4,
                "source": {"label": "Wikipedia: L. van Beethoven", "url": _BEETHOVEN},
                "tags": ["baptism"],
            },
            {
                "id": "e8",
                "track_id": "t3",
                "title": "Symphony No. 9",
                "description": "Premiered in Vienna with the composer conducting.",
                "start": {
                    "year": 1824,
                    "month": 5,
                    "day": 7,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 5,
                "source": {"label": "Wikipedia: Symphony No. 9", "url": "https://en.wikipedia.org/wiki/Symphony_No._9_(Beethoven)"},
                "tags": ["work"],
            },
            {
                "id": "e9",
                "track_id": "t3",
                "title": "Dies in Vienna",
                "description": "Died in Vienna during a thunderstorm.",
                "start": {
                    "year": 1827,
                    "month": 3,
                    "day": 26,
                    "precision": "day",
                    "certainty": "exact",
                    "calendar": "gregorian",
                },
                "importance": 3,
                "source": {"label": "Wikipedia: L. van Beethoven", "url": _BEETHOVEN},
                "tags": ["death"],
            },
        ],
    }


def _demo_gather(draft: dict | None) -> dict[str, Any]:
    draft = draft or {}
    name = str(draft.get("name") or DEMO_NAME).strip() or DEMO_NAME
    description = (
        str(draft.get("description") or DEMO_DESCRIPTION).strip() or DEMO_DESCRIPTION
    )
    bounds = draft.get("bounds") or DEMO_BOUNDS.model_dump(mode="json")
    return {
        "reply": (
            "I have what I need. The timebounds cover the three composers; edit "
            "any detail, then confirm when you are ready."
        ),
        "questions": [],
        "ready": True,
        "draft": {"name": name, "description": description, "bounds": bounds},
    }


def _demo_record(*, phase: str, settings: Any, messages: list[dict], data: dict) -> dict:
    now = utc_now()
    return {
        "phase": phase,
        "attempt": 1,
        "endpoint": "demo://stairline",
        "started_at": now,
        "finished_at": utc_now(),
        "duration_seconds": 0.0,
        "status": "ok",
        "request": {
            "model": "demo",
            "parameters": {
                "temperature": getattr(settings, "temperature", None),
                "max_tokens": getattr(settings, "max_tokens", None),
            },
            "messages": messages,
        },
        "response": {
            "raw_text": json.dumps(data, ensure_ascii=False, indent=2),
            "finish_reason": "stop",
            "response_id": f"demo-{phase}",
            "model": "demo",
            "provider": "demo",
        },
        "usage": {},
        "warnings": [],
        "error": None,
    }


class DemoLLMClient:
    """The fake LLM. It mimics ``LLMClient.call_json`` and never uses HTTP."""

    def __init__(self, draft: dict | None = None):
        self.draft = draft

    async def call_json(
        self,
        *,
        phase: str,
        settings: Any,
        messages: list[dict],
    ) -> tuple[dict, list[dict]]:
        await asyncio.sleep(0.2)
        data = _demo_gather(self.draft) if phase == "gather" else demo_create_data()
        return data, [_demo_record(phase=phase, settings=settings, messages=messages, data=data)]


def seed_demo_timeline(store: TimelineStore) -> str | None:
    """Create the demo timeline once, in the temporary demo state directory."""
    if store.list_summaries():
        return None
    content, _warnings = normalise_timeline(
        demo_create_data(),
        DEMO_BOUNDS,
        max_tracks=500,
        max_events=5000,
        max_generated_events=300,
    )
    now = utc_now()
    meta = TimelineMeta(
        id=new_id(),
        name=DEMO_NAME,
        description=DEMO_DESCRIPTION,
        bounds=DEMO_BOUNDS,
        created_at=now,
        updated_at=now,
    )
    call = _demo_record(
        phase="create",
        settings=None,
        messages=[{"role": "system", "content": "Demo fixture."}],
        data=demo_create_data(),
    )
    store.save(
        meta,
        content,
        TimelineLLM(calls=[call], totals={}),
    )
    return meta.id

from __future__ import annotations

import pytest

from dates import HistoricalDate
from models import (
    Bounds,
    Event,
    Group,
    TimelineContent,
    TimelineLLM,
    TimelineMeta,
    Track,
)
from storage import TimelineStore, utc_now


@pytest.fixture(autouse=True)
def isolated_home(tmp_path, monkeypatch):
    """Never read or write the developer's real config, state or key."""
    monkeypatch.setenv("STAIRLINE_CONFIG_DIR", str(tmp_path / "config"))
    monkeypatch.setenv("STAIRLINE_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.delenv("STAIRLINE_OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    yield


@pytest.fixture
def store(tmp_path):
    return TimelineStore(tmp_path / "timelines")


@pytest.fixture
def sample_meta():
    now = utc_now()
    return TimelineMeta(
        id="a" * 16,
        name="Classical Music Composers",
        description="Composers from the Baroque to the early twentieth century.",
        bounds=Bounds(start_year=1600, end_year=1950),
        created_at=now,
        updated_at=now,
    )


@pytest.fixture
def sample_content():
    return TimelineContent(
        tracks=[
            Track(id="t1", name="J. S. Bach", group_id="g1", color="gold"),
            Track(id="t2", name="Claudio Monteverdi", group_id="g1", color="terracotta"),
        ],
        groups=[Group(id="g1", name="Baroque")],
        events=[
            Event(
                id="e1",
                track_id="t1",
                title="Born in Eisenach",
                start=HistoricalDate(year=1685, precision="year"),
                importance=4,
            ),
            Event(
                id="e2",
                track_id="t2",
                title="L'Orfeo",
                start=HistoricalDate(year=1607, precision="year"),
                importance=5,
            ),
        ],
    )


@pytest.fixture
def sample_llm():
    return TimelineLLM(
        calls=[
            {
                "phase": "gather",
                "status": "ok",
                "request": {"model": "test/model"},
                "usage": {"total_tokens": 12, "cost": 0.0001},
            }
        ],
        totals={"total_tokens": 12, "cost": 0.0001},
    )

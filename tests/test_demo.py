from __future__ import annotations

import time

from fastapi.testclient import TestClient

import server
from demo import DEMO_BOUNDS, demo_create_data, seed_demo_timeline
from llm import normalise_timeline
from storage import TimelineStore


def test_demo_fixture_is_referenced_and_inside_its_bounds():
    content, warnings = normalise_timeline(
        demo_create_data(),
        DEMO_BOUNDS,
        max_tracks=500,
        max_events=5000,
        max_generated_events=300,
    )
    assert warnings == []
    assert len(content.tracks) == 3
    assert len(content.events) == 9
    for event in content.events:
        assert event.source is not None
        assert event.source.url.startswith("https://")


def test_seed_demo_timeline_is_idempotent(tmp_path):
    store = TimelineStore(tmp_path / "timelines")
    first = seed_demo_timeline(store)
    assert first is not None
    assert seed_demo_timeline(store) is None
    rows = store.list_summaries()
    assert len(rows) == 1
    assert rows[0]["counts"]["unreferenced"] == 0
    assert rows[0]["counts"]["events"] == 9


def test_demo_create_flow_without_a_key(monkeypatch, tmp_path):
    monkeypatch.setenv("STAIRLINE_DEMO", "1")
    monkeypatch.setenv("STAIRLINE_CONFIG_DIR", str(tmp_path / "config"))
    monkeypatch.setenv("STAIRLINE_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.delenv("STAIRLINE_OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    with TestClient(server.app) as client:
        health = client.get("/api/health").json()
        assert health["configured"] is True
        assert health["demo"] is True
        assert health["gather_model"] == "demo"

        seeded = client.get("/api/timelines").json()
        assert len(seeded) == 1
        assert seeded[0]["name"] == "Classical Music Composers"

        session = client.post(
            "/api/gather/sessions",
            json={"name": "Demo flow", "description": "A demo timeline."},
        )
        assert session.status_code == 201
        session_id = session.json()["id"]
        started = client.post(f"/api/gather/sessions/{session_id}/start")
        assert started.status_code == 200
        body = started.json()
        assert body["ready"] is True
        assert body["draft"]["bounds"] == {
            "start_year": 1685,
            "end_year": 1830,
        }

        confirmed = client.post(
            f"/api/gather/sessions/{session_id}/confirm",
            json={
                "name": "Demo flow",
                "description": "A demo timeline.",
                "bounds": {"start_year": 1685, "end_year": 1830},
            },
        )
        assert confirmed.status_code == 200

        generated = client.post(f"/api/gather/sessions/{session_id}/generate")
        assert generated.status_code == 202
        job_id = generated.json()["job_id"]
        job = {}
        for _ in range(50):
            job = client.get(f"/api/jobs/{job_id}").json()
            if job["status"] in {"done", "failed", "cancelled"}:
                break
            time.sleep(0.05)
        assert job["status"] == "done"
        assert job["result"]["events"]
        assert job["warnings"] == []

        saved = client.post(
            "/api/timelines",
            json={
                "job_id": job_id,
                "name": "Demo flow",
                "description": "A demo timeline.",
            },
        )
        assert saved.status_code == 201
        timeline_id = saved.json()["id"]
        metadata = client.get(f"/api/timelines/{timeline_id}/metadata").json()
        assert metadata["llm"]["calls"]
        phases = {call["phase"] for call in metadata["llm"]["calls"]}
        assert {"gather", "create"} <= phases

from __future__ import annotations

import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient

import server
from models import Settings


def configured_settings() -> Settings:
    return Settings.model_validate(
        {
            "gather": {"model": "gather/model", "effort": "low", "max_tokens": 1000},
            "create": {"model": "create/model", "effort": "medium", "max_tokens": 3000},
            "limits": {"max_tracks": 100, "max_events": 1000, "max_generated_events": 50},
        }
    )


GATHER_REPLY = {
    "reply": "That is enough to begin.",
    "questions": [],
    "ready": True,
    "draft": {
        "name": "Classical Music Composers",
        "description": "Composers and their major works.",
        "bounds": {"start_year": 1600, "end_year": 1800},
    },
}

CREATE_REPLY = {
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
            "start": {"year": 1727, "precision": "year"},
            "importance": 5,
            "source": {"label": "Wikipedia", "url": "https://example.com/passion"},
        },
        {
            "id": "e2",
            "track_id": "t1",
            "title": "An event without a reference",
            "start": {"year": 1730, "precision": "year"},
            "importance": 2,
        },
    ],
}


@pytest.fixture
def mock_http():
    calls: list[dict] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        calls.append(body)
        system = body["messages"][0]["content"]
        payload = GATHER_REPLY if "You help a person" in system else CREATE_REPLY
        return httpx.Response(
            200,
            json={
                "id": f"response-{len(calls)}",
                "model": body["model"],
                "provider": "test",
                "choices": [
                    {
                        "message": {"content": json.dumps(payload)},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {
                    "prompt_tokens": 100,
                    "completion_tokens": 50,
                    "total_tokens": 150,
                    "cost": 0.0005,
                },
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    yield client, calls


@pytest.fixture
def api(monkeypatch, mock_http):
    monkeypatch.setenv("OPENROUTER_API_KEY", "super-secret-test-key")
    http, calls = mock_http
    settings = configured_settings()
    server.app.dependency_overrides[server.get_settings] = lambda: settings
    server.app.dependency_overrides[server.get_http] = lambda: http
    with TestClient(server.app) as client:
        yield client, calls
    server.app.dependency_overrides.clear()


def test_full_gather_generate_review_and_save(api):
    client, calls = api
    created = client.post(
        "/api/gather/sessions",
        json={"name": "Classical Music Composers", "description": "Composers and works."},
    )
    assert created.status_code == 201
    session = created.json()
    session_id = session["id"]
    assert session["status"] == "new"
    assert session["messages"][0]["role"] == "user"

    started = client.post(f"/api/gather/sessions/{session_id}/start")
    assert started.status_code == 200
    session = started.json()
    assert session["ready"] is True
    assert session["status"] == "ready"
    assert session["draft"]["bounds"] == {"start_year": 1600, "end_year": 1800}
    assert len(session["messages"]) == 2
    assert len(calls) == 1

    confirmed = client.post(
        f"/api/gather/sessions/{session_id}/confirm",
        json={
            "name": "Classical Music Composers",
            "description": "Composers and their major works.",
            "bounds": {"start_year": 1600, "end_year": 1800},
        },
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "confirmed"

    generated = client.post(f"/api/gather/sessions/{session_id}/generate")
    assert generated.status_code == 202
    job_id = generated.json()["job_id"]

    job = None
    for _ in range(200):
        response = client.get(f"/api/jobs/{job_id}")
        assert response.status_code == 200
        job = response.json()
        if job["status"] in {"done", "failed", "cancelled"}:
            break
        time.sleep(0.02)
    assert job is not None
    assert job["status"] == "done", job
    assert job["result"]["tracks"][0]["name"] == "J. S. Bach"
    assert any("no reference" in warning for warning in job["warnings"])
    assert len(calls) == 2

    saved = client.post(
        "/api/timelines",
        json={
            "job_id": job_id,
            "name": "Classical Music Composers",
            "description": "Composers and their major works.",
        },
    )
    assert saved.status_code == 201, saved.text
    meta = saved.json()
    timeline_id = meta["id"]
    assert meta["name"] == "Classical Music Composers"
    assert meta["bounds"] == {"start_year": 1600, "end_year": 1800}
    assert meta["counts"]["tracks"] == 1
    assert meta["counts"]["events"] == 2
    assert meta["counts"]["unreferenced"] == 1

    metadata = client.get(f"/api/timelines/{timeline_id}/metadata")
    assert metadata.status_code == 200
    llm = metadata.json()["llm"]
    phases = [call["phase"] for call in llm["calls"]]
    assert "gather" in phases
    assert "create" in phases
    assert llm["totals"]["total_tokens"] == 300
    assert "super-secret-test-key" not in metadata.text
    assert "super-secret-test-key" not in saved.text

    detail = client.get(f"/api/timelines/{timeline_id}")
    assert detail.status_code == 200
    assert detail.json()["content"]["events"][0]["title"] == "St Matthew Passion"

    listed = client.get("/api/timelines")
    assert listed.status_code == 200
    assert listed.json()[0]["id"] == timeline_id

    again = client.post(
        "/api/timelines",
        json={
            "job_id": job_id,
            "name": "Classical Music Composers",
            "description": "Composers and their major works.",
        },
    )
    assert again.status_code == 201
    assert again.json()["id"] == timeline_id


def test_gather_requires_a_key(monkeypatch):
    monkeypatch.delenv("STAIRLINE_OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with TestClient(server.app) as client:
        response = client.post(
            "/api/gather/sessions",
            json={"name": "A timeline", "description": "A description."},
        )
    assert response.status_code == 503
    assert "STAIRLINE_OPENROUTER_API_KEY" in response.json()["error"]["message"]

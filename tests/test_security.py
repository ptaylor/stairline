from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

import config
import server
from models import Settings
from storage import TimelineStore


@pytest.fixture
def client():
    with TestClient(server.app) as test_client:
        yield test_client
    server.app.dependency_overrides.clear()


def configured_settings() -> Settings:
    return Settings.model_validate(
        {
            "gather": {"model": "vendor/gather", "effort": "low"},
            "create": {"model": "vendor/create", "effort": "high"},
        }
    )


def test_health_reports_configuration_without_the_key(client, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "super-secret-test-key")
    settings = configured_settings()
    server.app.dependency_overrides[server.get_settings] = lambda: settings
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is True
    assert body["key_configured"] is True
    assert body["gather_model"] == "vendor/gather"
    assert "super-secret-test-key" not in response.text


def test_health_without_configuration(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["configured"] is False
    assert response.json()["key_configured"] is False


def test_security_headers(client):
    response = client.get("/api/health")
    assert "default-src 'none'" in response.headers["content-security-policy"]
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["cache-control"] == "no-cache"
    script = client.get("/js/screens/metadata.js")
    assert script.status_code == 200
    assert script.headers["cache-control"] == "no-cache"


def test_foreign_origin_is_rejected(client):
    response = client.put(
        "/api/settings",
        json={},
        headers={"Origin": "https://evil.example"},
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "origin_rejected"


def test_localhost_origin_is_allowed(client):
    payload = {
        "gather": {"model": "gather/model", "effort": "low"},
        "create": {"model": "create/model", "effort": "medium"},
    }
    response = client.put(
        "/api/settings",
        json=payload,
        headers={"Origin": "http://127.0.0.1:47832"},
    )
    assert response.status_code == 200
    assert response.json()["settings"]["gather"]["model"] == "gather/model"


def test_oversized_json_body_is_rejected_before_parsing(client):
    response = client.put(
        "/api/settings",
        content=b"x" * (server.MAX_BODY_BYTES + 1),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "too_large"


def test_timeline_api_and_immutable_bounds(
    client, store, sample_meta, sample_content
):
    store.save(sample_meta, sample_content)
    server.app.dependency_overrides[server.get_store] = lambda: store

    listed = client.get("/api/timelines")
    assert listed.status_code == 200
    assert listed.json()[0]["id"] == sample_meta.id

    detail = client.get(f"/api/timelines/{sample_meta.id}")
    assert detail.status_code == 200
    assert detail.json()["meta"]["name"] == sample_meta.name

    metadata = client.get(f"/api/timelines/{sample_meta.id}/metadata")
    assert metadata.status_code == 200
    assert metadata.json()["llm"]["calls"] == []

    patched = client.patch(
        f"/api/timelines/{sample_meta.id}",
        json={"name": "New name"},
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "New name"

    rejected = client.patch(
        f"/api/timelines/{sample_meta.id}",
        json={"bounds": {"start_year": 1, "end_year": 2}},
    )
    assert rejected.status_code == 422
    assert rejected.json()["error"]["code"] == "validation_error"

    deleted = client.delete(f"/api/timelines/{sample_meta.id}")
    assert deleted.status_code == 204
    missing = client.get(f"/api/timelines/{sample_meta.id}")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "not_found"


def test_settings_are_saved_without_the_key(client, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "super-secret-test-key")
    payload = {
        "gather": {"model": "gather/model", "effort": "low"},
        "create": {"model": "create/model", "effort": "medium"},
    }
    response = client.put("/api/settings", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is True
    assert body["key_configured"] is True
    assert "super-secret-test-key" not in response.text
    saved = json.loads(config.settings_path().read_text())
    assert saved["gather"]["model"] == "gather/model"
    assert "super-secret-test-key" not in config.settings_path().read_text()
    assert "OPENROUTER_API_KEY" not in config.settings_path().read_text()


def test_static_assets_and_icon_allowlist(client):
    index = client.get("/")
    assert index.status_code == 200
    assert index.headers["content-type"].startswith("text/html")

    app_js = client.get("/app.js")
    assert app_js.status_code == 200
    assert "javascript" in app_js.headers["content-type"]

    theme_boot = client.get("/js/theme-boot.js")
    assert theme_boot.status_code == 200

    icon = client.get("/icons/icon.svg")
    assert icon.status_code == 200
    assert icon.headers["content-type"].startswith("image/svg+xml")

    proposal = client.get("/icons/proposals/03-strata.svg")
    assert proposal.status_code == 404

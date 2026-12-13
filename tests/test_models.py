from __future__ import annotations

from fastapi.testclient import TestClient

import server
from model_catalogue import (
    DEFAULT_CREATE_MODEL,
    DEFAULT_GATHER_MODEL,
    load_catalogue,
)


def test_catalogue_contains_defaults_and_recommendations():
    catalogue = load_catalogue()
    assert catalogue["total_count"] == 466
    assert len(catalogue["models"]) == 466
    ids = {model["id"] for model in catalogue["models"]}
    assert DEFAULT_GATHER_MODEL in ids
    assert DEFAULT_CREATE_MODEL in ids
    gather = {model["id"] for model in catalogue["recommended"]["gather"]}
    create = {model["id"] for model in catalogue["recommended"]["create"]}
    assert DEFAULT_GATHER_MODEL in gather
    assert DEFAULT_CREATE_MODEL in create
    assert len(gather) == 3
    assert len(create) == 6


def test_models_endpoint_is_public_and_shaped_for_the_picker():
    with TestClient(server.app) as client:
        response = client.get("/api/models")
    assert response.status_code == 200
    body = response.json()
    assert body["total_count"] == 466
    assert len(body["models"]) == 466
    first = body["models"][0]
    assert {"id", "name", "provider", "variant", "context_length"} <= set(first)
    assert "recommended" in body

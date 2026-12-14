from __future__ import annotations

import json

import config
from model_catalogue import DEFAULT_CREATE_MODEL, DEFAULT_GATHER_MODEL
from models import Settings


def test_xdg_paths_and_explicit_overrides(tmp_path, monkeypatch):
    monkeypatch.delenv("STAIRLINE_CONFIG_DIR")
    monkeypatch.delenv("STAIRLINE_STATE_DIR")
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "xdg-config"))
    monkeypatch.setenv("XDG_STATE_HOME", str(tmp_path / "xdg-state"))
    assert config.config_dir() == tmp_path / "xdg-config" / "stairline"
    assert config.state_dir() == tmp_path / "xdg-state" / "stairline"
    assert config.timelines_dir() == tmp_path / "xdg-state" / "stairline" / "timelines"

    monkeypatch.setenv("STAIRLINE_CONFIG_DIR", str(tmp_path / "mine"))
    monkeypatch.setenv("STAIRLINE_STATE_DIR", str(tmp_path / "state-mine"))
    assert config.config_dir() == tmp_path / "mine"
    assert config.state_dir() == tmp_path / "state-mine"


def test_missing_settings_use_defaults():
    settings = config.load_settings()
    assert settings.gather.model == DEFAULT_GATHER_MODEL
    assert settings.create.model == DEFAULT_CREATE_MODEL
    assert settings.models_configured is True
    assert config.is_configured(settings) is False


def test_save_load_round_trip_and_no_key(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "super-secret-test-key")
    settings = Settings.model_validate(
        {
            "gather": {"model": "vendor/gather", "effort": "low"},
            "create": {"model": "vendor/create", "effort": "high"},
        }
    )
    saved = config.save_settings(settings)
    assert saved.gather.model == "vendor/gather"
    assert config.settings_path().exists()
    text = config.settings_path().read_text()
    assert "super-secret-test-key" not in text
    assert "OPENROUTER_API_KEY" not in text
    loaded = config.load_settings()
    assert loaded.create.model == "vendor/create"
    assert config.is_configured(loaded) is True


def test_seed_settings_is_idempotent():
    assert config.seed_settings() is True
    first = config.settings_path().read_text()
    assert config.seed_settings() is False
    assert config.settings_path().read_text() == first
    assert json.loads(first)["gather"]["model"] == DEFAULT_GATHER_MODEL
    assert json.loads(first)["create"]["model"] == DEFAULT_CREATE_MODEL


def test_malformed_settings_fall_back_to_defaults():
    config.settings_path().parent.mkdir(parents=True, exist_ok=True)
    config.settings_path().write_text("{ this is not json", encoding="utf-8")
    settings = config.load_settings()
    assert settings.gather.model == DEFAULT_GATHER_MODEL
    assert settings.create.model == DEFAULT_CREATE_MODEL
    # The broken file is left on disk for the user to repair.
    assert config.settings_path().read_text() == "{ this is not json"


def test_empty_legacy_models_are_filled_with_defaults():
    config.settings_path().parent.mkdir(parents=True, exist_ok=True)
    config.settings_path().write_text(
        json.dumps(
            {
                "version": 1,
                "gather": {"model": ""},
                "create": {"model": ""},
            }
        ),
        encoding="utf-8",
    )
    settings = config.load_settings()
    assert settings.gather.model == DEFAULT_GATHER_MODEL
    assert settings.create.model == DEFAULT_CREATE_MODEL


def test_api_key_prefers_stairline_name_and_keeps_fallback(monkeypatch):
    assert config.api_key() == ""
    monkeypatch.setenv("OPENROUTER_API_KEY", "  fallback  ")
    assert config.api_key() == "fallback"
    monkeypatch.setenv("STAIRLINE_OPENROUTER_API_KEY", "  preferred  ")
    assert config.api_key() == "preferred"
    monkeypatch.setenv("STAIRLINE_OPENROUTER_API_KEY", "   ")
    assert config.api_key() == "fallback"
    assert config.key_configured() is True

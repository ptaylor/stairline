"""Configuration paths and settings for StairLíne.

State lives under ``XDG_STATE_HOME/stairline`` (default
``~/.local/state/stairline``); settings live under
``XDG_CONFIG_HOME/stairline`` (default ``~/.config/stairline``). The OpenRouter
key is never one of these files: it is read only from the environment, preferring
``STAIRLINE_OPENROUTER_API_KEY`` and accepting ``OPENROUTER_API_KEY`` as the
fallback.
"""

from __future__ import annotations

import json
import logging
import os
import tempfile
from pathlib import Path

from models import Settings
from model_catalogue import DEFAULT_CREATE_MODEL, DEFAULT_GATHER_MODEL

log = logging.getLogger("stairline.config")

APP_NAME = "stairline"
PREFERRED_API_KEY_ENV = "STAIRLINE_OPENROUTER_API_KEY"
FALLBACK_API_KEY_ENV = "OPENROUTER_API_KEY"
API_KEY_ENV_NAMES = (PREFERRED_API_KEY_ENV, FALLBACK_API_KEY_ENV)


def _xdg(env_name: str, fallback: str) -> Path:
    value = os.environ.get(env_name, "").strip()
    return Path(value).expanduser() if value else Path(fallback).expanduser()


def config_dir() -> Path:
    override = os.environ.get("STAIRLINE_CONFIG_DIR", "").strip()
    if override:
        return Path(override).expanduser()
    return _xdg("XDG_CONFIG_HOME", "~/.config") / APP_NAME


def state_dir() -> Path:
    override = os.environ.get("STAIRLINE_STATE_DIR", "").strip()
    if override:
        return Path(override).expanduser()
    return _xdg("XDG_STATE_HOME", "~/.local/state") / APP_NAME


def settings_path() -> Path:
    return config_dir() / "settings.json"


def timelines_dir() -> Path:
    return state_dir() / "timelines"


def ensure_dirs() -> None:
    config_dir().mkdir(parents=True, exist_ok=True)
    timelines_dir().mkdir(parents=True, exist_ok=True)


def api_key() -> str:
    """Return the configured key, preferring STAIRLINE_OPENROUTER_API_KEY.

    OPENROUTER_API_KEY remains accepted so existing shells and .env files keep
    working. An empty preferred variable falls through to the older name.
    """
    for name in API_KEY_ENV_NAMES:
        value = os.environ.get(name, "").strip()
        if value:
            return value
    return ""


def demo_mode() -> bool:
    """True when the launcher started the app with ``--demo``.

    Demo mode never touches real state or the network: the launcher points the
    XDG directories at a temporary directory, and the server uses a deterministic
    fake model. It is opted into per process, never persisted.
    """
    return os.environ.get("STAIRLINE_DEMO", "").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }


def key_configured() -> bool:
    return bool(api_key())


def is_configured(settings: Settings) -> bool:
    if demo_mode():
        return True
    return key_configured() and settings.models_configured


def default_settings() -> Settings:
    return Settings()


def _with_default_models(settings: Settings) -> Settings:
    """Fill a legacy empty model field with the shipped default.

    Older settings files, including the one ``install.sh`` seeded before the
    recommended models were chosen, can contain an empty slug. Treating that as
    a request to remain unconfigured would hide the new defaults, so both empty
    fields are filled. An explicit non-empty slug is never changed.
    """
    data = settings.model_dump(mode="json")
    changed = False
    if not data["gather"]["model"]:
        data["gather"]["model"] = DEFAULT_GATHER_MODEL
        changed = True
    if not data["create"]["model"]:
        data["create"]["model"] = DEFAULT_CREATE_MODEL
        changed = True
    return Settings.model_validate(data) if changed else settings


def load_settings() -> Settings:
    """Read settings.json, falling back to defaults on any problem.

    A malformed file must not stop the app from starting: the user needs the
    Settings screen to fix it. The fallback is logged and never silently saved
    over the broken file.
    """
    path = settings_path()
    if not path.exists():
        return default_settings()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("settings.json must contain an object")
        return _with_default_models(Settings.model_validate(data))
    except Exception as exc:  # noqa: BLE001 - a broken config is a UI problem
        log.warning("Could not read %s (%s); using defaults", path, exc)
        return default_settings()


def _write_json_atomic(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)


def save_settings(settings: Settings) -> Settings:
    """Validate and atomically persist settings; returns the validated model."""
    validated = Settings.model_validate(settings.model_dump(mode="json"))
    validated = _with_default_models(validated)
    _write_json_atomic(settings_path(), validated.model_dump(mode="json"))
    return validated


def seed_settings() -> bool:
    """Create settings.json from the example if it is missing.

    Returns True when a file was written. Used by install.sh and by a first
    server start; an existing file is never overwritten.
    """
    path = settings_path()
    if path.exists():
        return False
    ensure_dirs()
    example = Path(__file__).with_name("settings.example.json")
    if example.exists():
        try:
            data = json.loads(example.read_text(encoding="utf-8"))
            validated = Settings.model_validate(data)
        except Exception:  # noqa: BLE001
            validated = default_settings()
    else:
        validated = default_settings()
    _write_json_atomic(path, validated.model_dump(mode="json"))
    return True

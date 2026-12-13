from __future__ import annotations

import pytest

from models import TimelineContent
from storage import (
    TimelineCorrupt,
    TimelineExists,
    TimelineNotFound,
)


def test_save_get_list_and_counts(store, sample_meta, sample_content, sample_llm):
    saved = store.save(sample_meta, sample_content, sample_llm)
    assert saved.counts.tracks == 2
    assert saved.counts.events == 2
    assert saved.counts.undated == 0
    assert saved.counts.outside_bounds == 0
    assert saved.counts.unreferenced == 2

    meta, content = store.get(sample_meta.id)
    assert meta.name == sample_meta.name
    assert len(content.tracks) == 2
    assert store.get_llm(sample_meta.id).calls[0]["phase"] == "gather"

    rows = store.list_summaries()
    assert len(rows) == 1
    assert rows[0]["id"] == sample_meta.id
    assert store.list_summaries(query="composers")
    assert store.list_summaries(query="zzz") == []


def test_save_is_atomic_and_leaves_no_temporary_directory(
    store, sample_meta, sample_content
):
    store.save(sample_meta, sample_content)
    entries = [entry.name for entry in store.root.iterdir()]
    assert entries == [sample_meta.id]


def test_duplicate_save_is_rejected(store, sample_meta, sample_content):
    store.save(sample_meta, sample_content)
    with pytest.raises(TimelineExists):
        store.save(sample_meta, sample_content)


def test_update_meta_changes_only_the_summary(store, sample_meta, sample_content):
    store.save(sample_meta, sample_content)
    updated = store.update_meta(
        sample_meta.id,
        name="New name",
        description="A new description.",
        updated_at="2030-01-01T00:00:00.000Z",
    )
    assert updated.name == "New name"
    assert updated.updated_at == "2030-01-01T00:00:00.000Z"
    assert updated.bounds == sample_meta.bounds
    meta, content = store.get(sample_meta.id)
    assert meta.name == "New name"
    assert len(content.tracks) == 2


def test_delete(store, sample_meta, sample_content):
    store.save(sample_meta, sample_content)
    store.delete(sample_meta.id)
    with pytest.raises(TimelineNotFound):
        store.get(sample_meta.id)


def test_invalid_ids_never_become_paths(store):
    for bad in ["../etc", "a" * 15, "z" * 16, ""]:
        with pytest.raises(TimelineNotFound):
            store.get_meta(bad)


def test_corrupt_meta_is_skipped_by_the_list(store, sample_meta, sample_content):
    store.save(sample_meta, sample_content)
    (store.root / sample_meta.id / "meta.json").write_text("{broken", encoding="utf-8")
    assert store.list_summaries() == []
    with pytest.raises(TimelineCorrupt):
        store.get_meta(sample_meta.id)


def test_corrupt_content_does_not_break_the_list(store, sample_meta, sample_content):
    store.save(sample_meta, sample_content)
    (store.root / sample_meta.id / "content.json").write_text("{broken", encoding="utf-8")
    assert len(store.list_summaries()) == 1
    assert store.get_meta(sample_meta.id).name == sample_meta.name
    with pytest.raises(TimelineCorrupt):
        store.get(sample_meta.id)


def test_unknown_and_out_of_bounds_events_are_counted(store, sample_meta):
    content = TimelineContent.model_validate(
        {
            "tracks": [{"id": "t1", "name": "A", "color": "gold"}],
            "events": [
                {
                    "id": "e1",
                    "track_id": "t1",
                    "title": "Undated",
                    "start": {"precision": "unknown"},
                },
                {
                    "id": "e2",
                    "track_id": "t1",
                    "title": "Outside",
                    "start": {"year": 2000, "precision": "year"},
                },
            ],
        }
    )
    saved = store.save(sample_meta, content)
    assert saved.counts.undated == 1
    assert saved.counts.outside_bounds == 1
    assert saved.counts.unreferenced == 2


def test_referenced_events_are_not_counted_as_unreferenced(store, sample_meta):
    content = TimelineContent.model_validate(
        {
            "tracks": [{"id": "t1", "name": "A", "color": "gold"}],
            "events": [
                {
                    "id": "e1",
                    "track_id": "t1",
                    "title": "Referenced",
                    "start": {"year": 1700, "precision": "year"},
                    "source": {"label": "Wikipedia", "url": "https://example.com/a"},
                },
                {
                    "id": "e2",
                    "track_id": "t1",
                    "title": "Unreferenced",
                    "start": {"year": 1701, "precision": "year"},
                },
            ],
        }
    )
    saved = store.save(sample_meta, content)
    assert saved.counts.unreferenced == 1


def test_missing_llm_file_is_an_empty_history(store, sample_meta, sample_content):
    store.save(sample_meta, sample_content)
    (store.root / sample_meta.id / "llm.json").unlink()
    history = store.get_llm(sample_meta.id)
    assert history.calls == []

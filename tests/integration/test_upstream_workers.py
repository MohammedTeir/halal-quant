"""Unit and integration tests for opt-in continuous upstream pipeline workers."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from apps.api.db import DecisionRecord, GenerationJob, NewsRecord, SignalRecord
from packages.config.settings import Settings
from packages.schemas.signals import AssetClass, Signal
from services.pipeline import decisions_worker, news_worker, signals_worker
from services.pipeline.schedule import is_us_equity_regular_session, prune_old_archives


def test_us_equity_regular_session_clock():
    # Monday 2026-11-02 15:00 UTC == 10:00 EST (regular hours)
    assert is_us_equity_regular_session(datetime(2026, 11, 2, 15, 0, tzinfo=UTC)) is True
    # Monday 2026-11-02 13:00 UTC == 08:00 EST (pre-market)
    assert is_us_equity_regular_session(datetime(2026, 11, 2, 13, 0, tzinfo=UTC)) is False
    # Sunday 2026-11-01 15:00 UTC (weekend)
    assert is_us_equity_regular_session(datetime(2026, 11, 1, 15, 0, tzinfo=UTC)) is False
    # Calendar override respected (early close at 18:00 UTC)
    op = datetime(2026, 11, 27, 14, 30, tzinfo=UTC)
    cl = datetime(2026, 11, 27, 18, 0, tzinfo=UTC)
    assert (
        is_us_equity_regular_session(
            datetime(2026, 11, 27, 19, 0, tzinfo=UTC), calendar_open=op, calendar_close=cl
        )
        is False
    )
    with pytest.raises(ValueError):
        is_us_equity_regular_session(datetime(2026, 11, 2, 15, 0))


def test_prune_old_archives_keeps_lock_and_latest(tmp_path: Path):
    (tmp_path / "worker.lock").write_bytes(b"lock")
    (tmp_path / "latest.json").write_text("{}")
    for i in range(5):
        d = tmp_path / f"2026120{i}T000000Z-abc{i}"
        d.mkdir()
        (d / "blob.bin").write_bytes(b"x" * 100)
    removed = prune_old_archives(tmp_path, max_bytes=350, keep_latest=2)
    assert removed == 2
    assert (tmp_path / "worker.lock").exists()
    assert (tmp_path / "latest.json").exists()
    remaining = sorted(p.name for p in tmp_path.iterdir() if p.is_dir())
    assert len(remaining) == 3
    assert remaining[-1].startswith("20261204")


def _settings(url: str) -> Settings:
    return Settings(
        database_url=url,
        gemini_enabled=True,
        gemini_model="gemini-2.5-flash",
        gemini_api_key="fixture-key",
        news_provider="finnhub",
        _env_file=None,
    )


def test_news_worker_dry_run_and_bounded_generation(client):
    sessions = sessionmaker(client.app.state.engine, expire_on_commit=False)
    now = datetime(2026, 12, 27, 16, 0, tzinfo=UTC)
    with sessions.begin() as db:
        rows = (
            ("0", "ODFL", False, 1),
            ("1", "IDXX", True, 1),
            ("2", "FAST", False, 1),
            ("3", "ODFL", False, 3),  # older ODFL row must not trigger a second job ID
        )
        for ch, sym, synth, hours_ago in rows:
            nid = ch * 64
            db.add(
                NewsRecord(
                    id=nid,
                    provider="finnhub",
                    item_id=f"item-{ch}",
                    revision=1,
                    story_key=ch * 64,
                    published_at=now - timedelta(hours=hours_ago),
                    received_at=now - timedelta(minutes=30),
                    payload={
                        "provider": "finnhub",
                        "item_id": f"item-{ch}",
                        "published_at": (now - timedelta(hours=hours_ago)).isoformat(),
                        "publication_basis": "provider_timestamp",
                        "headline": f"{sym} operational update",
                        "body": f"{sym} filed quarterly operational update.",
                        "symbols": [sym],
                        "asset_classes": ["stock"],
                        "synthetic": synth,
                    },
                )
            )
    settings = _settings(str(client.app.state.engine.url))
    calls = []

    def fake_gen(job_sessions, req, _settings, clock):
        calls.append(req.symbol)
        with job_sessions.begin() as db:
            db.add(
                GenerationJob(
                    id=req.classification_id,
                    request_sha256="a" * 64,
                    owner="test",
                    status="SUCCEEDED",
                    created_at=clock(),
                    completed_at=clock(),
                    payload={"request": req.model_dump(mode="json")},
                )
            )
        return {
            "assessment": {
                "event_type": "earnings",
                "sentiment": "neutral",
                "confidence": 0.5,
                "recommended_policy": "allow",
                "requires_human_review": False,
            }
        }

    # Dry-run never calls generator
    dry = news_worker.run_once(
        sessions,
        settings,
        symbols=["ODFL", "IDXX", "FAST"],
        max_per_cycle=2,
        generate=False,
        clock=lambda: now,
        generator=fake_gen,
    )
    assert calls == []
    assert dry["processed"] == 2
    assert all(o["status"] == "READY_FOR_GENERATION" for o in dry["outcomes"])
    assert all(o["symbol"] != "IDXX" for o in dry["outcomes"])

    # Opt-in generate calls fake generator bounded to max_per_cycle=1
    live = news_worker.run_once(
        sessions,
        settings,
        symbols=["ODFL", "FAST"],
        max_per_cycle=1,
        generate=True,
        clock=lambda: now,
        generator=fake_gen,
    )
    assert calls == ["ODFL"]
    assert live["outcomes"][0]["status"] == "SUCCEEDED"
    assert live["authorized"] is False and live["orders_submitted"] == 0

    # Once ODFL's newest row is classified, the older ODFL row must NOT be queued
    follow_up = news_worker.run_once(
        sessions,
        settings,
        symbols=["ODFL"],
        max_per_cycle=3,
        generate=False,
        clock=lambda: now,
        generator=fake_gen,
    )
    assert follow_up["processed"] == 0


def test_signals_worker_persists_idempotently_and_handles_no_signal(client):
    sessions = sessionmaker(client.app.state.engine, expire_on_commit=False)
    now = datetime(2026, 12, 27, 16, 0, tzinfo=UTC)
    idx = pd.date_range(end=now - timedelta(days=1), periods=240, freq="B", tz=UTC)
    closes = np.linspace(100.0, 140.0, len(idx))
    bars = pd.DataFrame(
        {
            "Open": closes - 0.5,
            "High": closes + 1.0,
            "Low": closes - 1.0,
            "Close": closes,
            "Volume": np.full(len(idx), 100000.0),
        },
        index=idx,
    )
    from services.market_data.csv_data import Dataset, DataSpec

    ds = Dataset(
        bars=bars,
        spec=DataSpec(
            source="alpaca_iex",
            symbol="ODFL",
            asset_class="stock",
            timeframe_seconds=86400,
            price_basis="split_adjusted",
            retrieved_at=now,
        ),
        csv_sha256="a" * 64,
        metadata_sha256="b" * 64,
    )
    # Smoke evaluate_dataset: returns either valid Signal or None (never fabricates)
    sig = signals_worker.evaluate_dataset(ds)
    assert sig is None or sig.symbol == "ODFL"

    explicit = Signal(
        schema_version="1.0",
        event_id="auto-sig:ODFL:1D:2026-12-26:ENTRY_CANDIDATE",
        strategy="adaptive_pullback",
        strategy_version="1.0.0",
        asset_class=AssetClass.STOCK,
        symbol="ODFL",
        timeframe="1D",
        action="ENTRY_CANDIDATE",
        bar_time=now - timedelta(hours=20),
        price=Decimal("140.00"),
    )
    first = signals_worker.persist_signal(sessions, explicit, now)
    second = signals_worker.persist_signal(sessions, explicit, now)
    assert first["status"] == "STORED"
    assert second["status"] == "DUPLICATE"
    with sessions() as db:
        assert len(db.scalars(select(SignalRecord)).all()) == 1


def test_decisions_worker_evaluates_fail_closed_and_is_idempotent(client):
    sessions = sessionmaker(client.app.state.engine, expire_on_commit=False)
    now = datetime(2026, 12, 27, 16, 0, tzinfo=UTC)
    sig = Signal(
        schema_version="1.0",
        event_id="auto-sig:ODFL:1D:2026-12-26:ENTRY_CANDIDATE",
        strategy="adaptive_pullback",
        strategy_version="1.0.0",
        asset_class=AssetClass.STOCK,
        symbol="ODFL",
        timeframe="1D",
        action="ENTRY_CANDIDATE",
        bar_time=now - timedelta(hours=2),
        price=Decimal("140.00"),
    )
    with sessions.begin() as db:
        db.add(
            SignalRecord(
                event_id=sig.event_id,
                payload=sig.model_dump(mode="json"),
                received_at=now - timedelta(minutes=10),
            )
        )
    settings = _settings(str(client.app.state.engine.url))
    run1 = decisions_worker.run_once(
        sessions, settings, symbols=["ODFL"], max_signal_age_minutes=1440, clock=lambda: now
    )
    assert run1["evaluated"] == 1
    assert run1["outcomes"][0]["status"] == "WAIT_DATA"
    assert run1["outcomes"][0]["authorized"] is False
    assert run1["orders_submitted"] == 0
    # Second run skips already-evaluated signal
    run2 = decisions_worker.run_once(
        sessions, settings, symbols=["ODFL"], max_signal_age_minutes=1440, clock=lambda: now
    )
    assert run2["evaluated"] == 0
    with sessions() as db:
        records = db.scalars(select(DecisionRecord)).all()
        assert len(records) == 1
        signal_gate = next(
            entry for entry in records[0].response["trace"] if entry["gate"] == "signal"
        )
        assert signal_gate["passed"] is False
        assert signal_gate["code"] == "WAIT_SIGNAL"

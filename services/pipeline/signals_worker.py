"""Causal daily stock signal worker using adaptive_pullback; never authorizes orders."""

import argparse
import json
import signal
import tempfile
import threading
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy.exc import SQLAlchemyError

from apps.api.db import AuditRecord, SignalRecord, session_factory, utcnow
from packages.config.settings import get_settings
from packages.schemas.signals import AssetClass, Signal
from services.market_data.csv_data import Dataset, load_csv
from services.market_data.providers.alpaca import NEW_YORK, AlpacaDaily, AlpacaError, save_snapshot
from services.pipeline.schedule import is_us_equity_regular_session
from services.technical_signals.strategies import defaults, features


def evaluate_dataset(dataset: Dataset) -> Signal | None:
    """Evaluate adaptive_pullback on the latest completed bar only."""
    if dataset.spec.asset_class != "stock":
        raise ValueError("Signals worker supports stock datasets only")
    config = defaults("adaptive_pullback")
    frame = features(dataset, config)
    last_time = frame.index[-1]
    last = frame.iloc[-1]
    if not bool(last["ready"]):
        return None
    if bool(last["entry"]):
        action = "ENTRY_CANDIDATE"
    elif bool(last["exit"]):
        action = "EXIT_CANDIDATE"
    else:
        return None
    bar_dt = last_time.to_pydatetime()
    bar_date = bar_dt.astimezone(NEW_YORK).date().isoformat()
    close_price = Decimal(str(round(float(dataset.bars.Close.iloc[-1]), 6)))
    event_id = f"auto-sig:{dataset.spec.symbol}:1D:{bar_date}:{action}"
    return Signal(
        schema_version="1.0",
        event_id=event_id,
        strategy="adaptive_pullback",
        strategy_version="1.0.0",
        asset_class=AssetClass.STOCK,
        symbol=dataset.spec.symbol,
        timeframe="1D",
        action=action,
        bar_time=bar_dt,
        price=close_price,
    )


def persist_signal(sessions, signal_event: Signal, now) -> dict:
    with sessions.begin() as db:
        existing = db.get(SignalRecord, signal_event.event_id)
        if existing is not None:
            return {"event_id": signal_event.event_id, "status": "DUPLICATE"}
        db.add(
            SignalRecord(
                event_id=signal_event.event_id,
                payload=signal_event.model_dump(mode="json"),
                received_at=now,
            )
        )
        db.add(
            AuditRecord(
                action="signal_generated",
                subject=signal_event.event_id,
                created_at=now,
            )
        )
    return {
        "event_id": signal_event.event_id,
        "symbol": signal_event.symbol,
        "action": signal_event.action,
        "status": "STORED",
    }


def _load_snapshot_dataset(snapshot: dict) -> Dataset:
    with tempfile.TemporaryDirectory(prefix="hq-sig-") as tmp:
        snap_dir = Path(tmp) / "snap"
        save_snapshot(snap_dir, snapshot)
        return load_csv(snap_dir / "bars.csv", snap_dir / "metadata.json")


def run_once(
    sessions,
    settings,
    *,
    symbols: list[str],
    lookback_days: int = 400,
    clock=utcnow,
    adapter=None,
) -> dict:
    if not 250 <= lookback_days <= 1200:
        raise ValueError("lookback_days must be between 250 and 1200")
    now = clock()
    end_date = now.astimezone(NEW_YORK).date() - timedelta(days=1)
    start_date = end_date - timedelta(days=lookback_days)
    client = adapter or AlpacaDaily(settings.alpaca_api_key, settings.alpaca_secret_key)
    results = []
    for symbol in symbols:
        try:
            snapshot = client.fetch(
                symbol, "stock", start_date, end_date, clock=lambda: now, adjustment="split"
            )
            dataset = _load_snapshot_dataset(snapshot)
            sig = evaluate_dataset(dataset)
            if sig is None:
                results.append({"symbol": symbol, "status": "NO_SIGNAL"})
            else:
                results.append(persist_signal(sessions, sig, now))
        except (AlpacaError, ValueError) as exc:
            results.append(
                {
                    "symbol": symbol,
                    "status": "FAILED",
                    "error": exc.args[0] if exc.args else "SIGNAL_FAILED",
                }
            )
    return {
        "worker": "technical_signals",
        "checked_at": now.isoformat(),
        "results": results,
        "authorized": False,
        "orders_submitted": 0,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--symbols", nargs="+", required=True)
    parser.add_argument("--lookback-days", type=int, default=400)
    parser.add_argument("--interval-seconds", type=int, default=3600)
    parser.add_argument("--market-hours-only", action="store_true")
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    if not 300 <= args.interval_seconds <= 86400:
        parser.error("Use 300..86400 seconds")
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    engine = None
    try:
        settings = get_settings()
        if "database_url" not in settings.model_fields_set:
            raise ValueError("DATABASE_URL not configured")
        engine, sessions = session_factory(settings.database_url)
        while not stop.is_set():
            now = utcnow()
            if args.market_hours_only and not is_us_equity_regular_session(now):
                print(
                    json.dumps({"worker": "technical_signals", "status": "OUTSIDE_SESSION"}),
                    flush=True,
                )
            else:
                result = run_once(
                    sessions, settings, symbols=args.symbols, lookback_days=args.lookback_days
                )
                print(json.dumps(result), flush=True)
            if args.once:
                return
            stop.wait(args.interval_seconds)
    except (ValueError, AlpacaError, SQLAlchemyError, OSError):
        parser.exit(1, "Signals worker unavailable; check private configuration and database.\n")
    finally:
        if engine is not None:
            engine.dispose()


if __name__ == "__main__":
    main()

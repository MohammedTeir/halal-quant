"""Bounded news classification worker delegating to classify_one (advisory only)."""

import argparse
import json
import signal
import threading
from datetime import timedelta

from sqlalchemy.exc import SQLAlchemyError

from apps.api.db import ClassificationRecord, GenerationJob, session_factory, utcnow
from packages.config.settings import get_settings
from services.market_data.event_store import aware, latest_events
from services.news_intelligence.classify_one import classify_one
from services.news_intelligence.generation import generate_classification
from services.pipeline.schedule import is_us_equity_regular_session


def run_once(
    sessions,
    settings,
    *,
    symbols: list[str],
    max_per_cycle: int = 3,
    generate: bool = False,
    clock=utcnow,
    generator=generate_classification,
) -> dict:
    if not 1 <= max_per_cycle <= 10:
        raise ValueError("max_per_cycle must be between 1 and 10")
    now = clock()
    pending: list[tuple[str, str]] = []
    with sessions() as db:
        recent = [
            row
            for row in latest_events(db, "news", now, "finnhub")
            if row.payload.get("synthetic") is False
            and "stock" in row.payload.get("asset_classes", [])
            and now - timedelta(hours=24) <= aware(row.published_at)
            and now - timedelta(hours=24) <= aware(row.received_at)
        ]
        for symbol in symbols:
            for row in recent:
                if symbol not in row.payload.get("symbols", []):
                    continue
                cls_id = f"auto-cls-{symbol}-{row.id[:24]}"
                if (
                    db.get(GenerationJob, cls_id) is None
                    and db.get(ClassificationRecord, cls_id) is None
                ):
                    pending.append((symbol, cls_id))
                # classify_one always picks the newest matching row for the symbol,
                # so do not fall through to older rows if the newest is already queued/done.
                break
            if len(pending) >= max_per_cycle:
                break
    outcomes = [
        classify_one(
            sessions,
            settings,
            symbol=symbol,
            classification_id=cls_id,
            generate=generate,
            clock=clock,
            generator=generator,
        )
        for symbol, cls_id in pending[:max_per_cycle]
    ]
    return {
        "worker": "news_classification",
        "checked_at": now.isoformat(),
        "generate": generate,
        "processed": len(outcomes),
        "outcomes": outcomes,
        "advisory_only": True,
        "authorized": False,
        "orders_submitted": 0,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--symbols", nargs="+", required=True)
    parser.add_argument("--max-per-cycle", type=int, default=3)
    parser.add_argument("--interval-seconds", type=int, default=300)
    parser.add_argument("--generate", action="store_true", help="Allow Gemini API calls")
    parser.add_argument("--market-hours-only", action="store_true")
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    if not 60 <= args.interval_seconds <= 3600:
        parser.error("Use 60..3600 seconds")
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
                    json.dumps({"worker": "news_classification", "status": "OUTSIDE_SESSION"}),
                    flush=True,
                )
            else:
                result = run_once(
                    sessions,
                    settings,
                    symbols=args.symbols,
                    max_per_cycle=args.max_per_cycle,
                    generate=args.generate,
                )
                print(json.dumps(result), flush=True)
            if args.once:
                return
            stop.wait(args.interval_seconds)
    except (ValueError, SQLAlchemyError, OSError):
        parser.exit(1, "News worker unavailable; check private configuration and database.\n")
    finally:
        if engine is not None:
            engine.dispose()


if __name__ == "__main__":
    main()

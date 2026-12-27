"""Automated decision evaluation worker delegating to store_evaluation (fail-closed)."""

import argparse
import json
import signal
import threading
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from apps.api.db import DecisionRecord, SignalRecord, session_factory, utcnow
from packages.config.settings import get_settings
from packages.schemas.intelligence import EvaluationRequest
from services.decision_engine.store import store_evaluation
from services.market_data.event_store import ImportConflict, digest
from services.pipeline.schedule import is_us_equity_regular_session


def run_once(
    sessions,
    settings,
    *,
    symbols: list[str] | None = None,
    max_signal_age_minutes: int = 1440,
    score: float = 0.0,
    max_per_cycle: int = 20,
    clock=utcnow,
) -> dict:
    if not 1 <= max_signal_age_minutes <= 10080:
        raise ValueError("max_signal_age_minutes must be between 1 and 10080")
    if type(score) not in (int, float) or not 0.0 <= score <= 1.0:
        raise ValueError("score must be between 0 and 1")
    now = clock()
    cutoff = now - timedelta(minutes=max_signal_age_minutes)
    symbol_set = set(symbols) if symbols else None
    outcomes = []
    with sessions.begin() as db:
        signals = db.scalars(
            select(SignalRecord)
            .where(SignalRecord.received_at >= cutoff, SignalRecord.received_at <= now)
            .order_by(SignalRecord.received_at.desc())
        ).all()
        for row in signals:
            if len(outcomes) >= max_per_cycle:
                break
            sym = row.payload.get("symbol")
            if symbol_set is not None and sym not in symbol_set:
                continue
            eval_id = f"auto-eval-{digest(row.event_id)[:24]}"
            if db.get(DecisionRecord, eval_id) is not None:
                continue
            req = EvaluationRequest(
                evaluation_id=eval_id,
                signal_id=row.event_id,
                score=float(score),
                as_of=now,
            )
            try:
                with db.begin_nested():
                    res = store_evaluation(db, req, now, settings)
                outcomes.append(
                    {
                        "evaluation_id": eval_id,
                        "signal_id": row.event_id,
                        "symbol": sym,
                        "status": res.get("status"),
                        "authorized": bool(res.get("authorized", False)),
                    }
                )
            except (ValueError, ImportConflict) as exc:
                outcomes.append(
                    {
                        "evaluation_id": eval_id,
                        "signal_id": row.event_id,
                        "symbol": sym,
                        "status": "SKIPPED",
                        "reason": str(exc),
                    }
                )
    return {
        "worker": "decision_evaluation",
        "checked_at": now.isoformat(),
        "evaluated": len(outcomes),
        "outcomes": outcomes,
        "orders_submitted": 0,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--symbols", nargs="*", default=None)
    parser.add_argument("--max-signal-age-minutes", type=int, default=1440)
    parser.add_argument(
        "--score",
        type=float,
        default=0.0,
        help="Explicit opportunity score [0..1]; defaults to 0.0 (fail-closed WAIT_SIGNAL)",
    )
    parser.add_argument("--interval-seconds", type=int, default=300)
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
                    json.dumps({"worker": "decision_evaluation", "status": "OUTSIDE_SESSION"}),
                    flush=True,
                )
            else:
                result = run_once(
                    sessions,
                    settings,
                    symbols=args.symbols or None,
                    max_signal_age_minutes=args.max_signal_age_minutes,
                    score=args.score,
                )
                print(json.dumps(result), flush=True)
            if args.once:
                return
            stop.wait(args.interval_seconds)
    except (ValueError, SQLAlchemyError, OSError):
        parser.exit(1, "Decisions worker unavailable; check private configuration and database.\n")
    finally:
        if engine is not None:
            engine.dispose()


if __name__ == "__main__":
    main()

"""Build trusted state on the server; clients cannot supply compliance or risk approvals."""

from datetime import timedelta

from sqlalchemy import select

from apps.api.db import AuditRecord, ClassificationRecord, DecisionRecord, SignalRecord
from packages.schemas.intelligence import Assessment, EvaluationRequest
from packages.schemas.signals import Signal
from services.decision_engine.engine import TrustedState, evaluate
from services.decision_engine.policies import (
    DecisionPolicy,
    assessment_restrictions,
    calendar_restrictions,
)
from services.market_data.coverage import coverage_status
from services.market_data.event_store import (
    ImportConflict,
    aware,
    check_as_of,
    digest,
    latest_events,
    observation,
)


def _scope(payload, symbol, asset_class):
    return (
        symbol in payload["symbols"]
        if payload["symbols"]
        else asset_class in payload["asset_classes"]
    )


def _feed(session, provider, kind, as_of, policy, signal, purpose):
    if provider is None:
        return {
            "provider": None,
            "kind": kind,
            "state": "UNCONFIGURED",
            "required_feed_available": False,
            "provider_independently_verified": False,
            "authorized_for_entry": False,
        }
    before = (
        policy.news_lookback_hours
        if kind == "news"
        else policy.earnings_after_hours
        if purpose == "earnings"
        else policy.macro_after_hours
    )
    after = (
        0
        if kind == "news"
        else policy.earnings_before_hours
        if purpose == "earnings"
        else policy.macro_before_hours
    )
    return coverage_status(
        session,
        provider,
        signal.symbol,
        signal.asset_class,
        purpose,
        as_of,
        as_of - timedelta(hours=before),
        as_of + timedelta(hours=after),
        timedelta(minutes=policy.feed_age_minutes),
    )


def intelligence_snapshot(session, signal, as_of, settings, policy):
    news_feed = _feed(
        session, settings.news_provider, "news", as_of, policy, signal, "company_news"
    )
    calendar_feed = _feed(
        session, settings.calendar_provider, "calendar", as_of, policy, signal, "macro_releases"
    )
    feeds = {
        "news": news_feed,
        "calendar": calendar_feed,
        "fomc": _feed(
            session, settings.fomc_provider, "calendar", as_of, policy, signal, "macro_releases"
        ),
    }
    if signal.asset_class == "stock":
        feeds["earnings"] = _feed(
            session, settings.earnings_provider, "calendar", as_of, policy, signal, "earnings"
        )
    articles = [
        row
        for row in latest_events(session, "news", as_of, settings.news_provider)
        if settings.news_provider is not None
        and _scope(row.payload, signal.symbol, signal.asset_class)
        and aware(row.published_at) >= as_of - timedelta(hours=policy.news_lookback_hours)
    ]
    configured_calendar = {
        p
        for p in (
            settings.calendar_provider,
            settings.fomc_provider,
            settings.earnings_provider if signal.asset_class == "stock" else None,
        )
        if p is not None
    }
    calendar = [
        observation(row)
        for row in latest_events(session, "calendar", as_of)
        if row.provider in configured_calendar
    ]
    windows = calendar_restrictions(calendar, signal.symbol, signal.asset_class, as_of, policy)
    active_ids = {row.id for row in latest_events(session, "news", as_of)}
    article_ids = {row.id for row in articles}
    classifications = session.scalars(
        select(ClassificationRecord)
        .where(
            ClassificationRecord.created_at <= as_of,
            ClassificationRecord.created_at
            >= as_of - timedelta(minutes=policy.assessment_age_minutes),
        )
        .order_by(ClassificationRecord.created_at, ClassificationRecord.id)
    )
    covered, reviews = set(), []
    considered = []
    for row in classifications:
        assessment = Assessment.model_validate(row.payload["assessment"])
        if (
            assessment.symbol != signal.symbol
            or assessment.asset_class != signal.asset_class
            or assessment.event_id not in article_ids
            or not set(assessment.source_ids) <= active_ids
        ):
            continue
        covered.update(set(assessment.source_ids) & article_ids)
        considered.append(
            {
                "classification_id": row.id,
                "created_at": aware(row.created_at).isoformat(),
                "model_name": row.payload["request"]["model_name"],
                "model_version": row.payload["request"]["model_version"],
                "prompt_version": row.payload["request"]["prompt_version"],
                "assessment": assessment.model_dump(mode="json"),
            }
        )
        reviews.extend(
            {"code": reason, "classification_id": row.id}
            for reason in assessment_restrictions(assessment, policy)
        )
    sentiments = {item["assessment"]["sentiment"] for item in considered}
    if {"positive", "negative"} <= sentiments:
        reviews.append(
            {
                "code": "CONFLICTING_ASSESSMENTS",
                "classification_ids": [item["classification_id"] for item in considered],
            }
        )
    # Positive advisory text never clears source-verification, missing-feed or calendar gates.
    blockers = []
    for name, feed in feeds.items():
        if not feed["required_feed_available"]:
            blockers.append(
                {"code": "REQUIRED_FEED_UNAVAILABLE", "kind": name, "state": feed["state"]}
            )
        if not feed["provider_independently_verified"]:
            blockers.append({"code": "PROVIDER_UNVERIFIED", "kind": name})
    missing = sorted(article_ids - covered)
    if missing:
        blockers.append({"code": "UNCLASSIFIED_NEWS", "source_ids": missing})
    return {
        "allows_entry": not (blockers or windows or reviews),
        "feed_blockers": blockers,
        "feeds": feeds,
        "event_restrictions": windows,
        "assessment_restrictions": reviews,
        "classifications": considered,
        "news_source_ids": sorted(article_ids),
        "calendar_snapshot": calendar,
    }


def store_evaluation(session, request: EvaluationRequest, now, settings):
    if request.control_check_id:
        from services.controls.store import lock_controls

        lock_controls(session)
        from apps.api.db import utcnow

        now = utcnow()
    checksum = digest(request.model_dump(mode="json"))
    existing = session.get(DecisionRecord, request.evaluation_id)
    if existing:
        if existing.request_sha256 != checksum:
            raise ImportConflict("Evaluation ID reused with different input")
        return existing.response | {"duplicate": True}
    as_of = check_as_of(request.as_of or now, now)
    record = session.get(SignalRecord, request.signal_id)
    if record is None or aware(record.received_at) > as_of:
        raise ValueError("Signal must already be known at the evaluation time")
    signal = Signal.model_validate(record.payload)
    if signal.bar_time > as_of:
        raise ValueError("Signal bar cannot be later than the evaluation time")
    policy = DecisionPolicy()
    intelligence = intelligence_snapshot(session, signal, as_of, settings, policy)
    fresh_signal = as_of - signal.bar_time <= timedelta(minutes=15)
    # These authorities do not exist yet. Do not promote webhook prices, imported
    # text, model claims or caller-supplied flags into broker/compliance evidence.
    controls = None
    context = None
    state = TrustedState(data_is_fresh=False, news_allows_entry=intelligence["allows_entry"])
    if request.control_check_id:
        from services.controls.store import revalidate_evaluation

        controls, context = revalidate_evaluation(
            session, request.control_check_id, signal, as_of, settings
        )
        passed = controls["research_controls_pass"]
        state = TrustedState(
            data_is_fresh=False,
            news_allows_entry=intelligence["allows_entry"],
            compliance_status=(
                "APPROVED"
                if context and context["compliance_pass"]
                else "REJECTED"
                if context and context["assessment"] and context["assessment"].status == "REJECTED"
                else "PENDING"
            ),
            instrument_permitted=bool(context and context["instrument_pass"]),
            risk_limits_allow_entry=bool(passed),
            ownership_verified=bool(passed and signal.action == "EXIT_CANDIDATE"),
            sellable_quantity=controls.get("quantity", "0")
            if passed and signal.action == "EXIT_CANDIDATE"
            else "0",
        )
    result = evaluate(signal.action, request.score, state, policy)
    response = result | {
        "evaluation_id": request.evaluation_id,
        "duplicate": False,
        "as_of": as_of.isoformat(),
        "recorded_at": now.isoformat(),
        "snapshot": {
            "signal": record.payload,
            "signal_received_at": aware(record.received_at).isoformat(),
            "signal_is_fresh": fresh_signal,
            "score": request.score,
            "policy": policy.model_dump(),
            "intelligence": intelligence,
            "trusted_state": state.model_dump(mode="json"),
            "controls": controls,
            "authority_basis": {
                "broker": "server_read_only_observation"
                if context and context["account_capture"]
                else "missing",
                "compliance": "role_attested_review"
                if context and context["assessment"]
                else "missing",
                "execution": "not_implemented",
            },
            "unavailable_authorities": [
                "verified_market_data",
                *(["broker"] if not context or not context["account_capture"] else []),
                *(["asset_compliance"] if not context or not context["assessment"] else []),
                *(["instrument_review"] if not context or not context["instrument"] else []),
                *(
                    ["portfolio_risk"]
                    if not controls or not controls["research_controls_pass"]
                    else []
                ),
                *(["ownership"] if not state.ownership_verified else []),
            ],
        },
    }
    session.add(
        DecisionRecord(
            id=request.evaluation_id,
            request_sha256=checksum,
            signal_id=request.signal_id,
            created_at=now,
            response=response,
        )
    )
    session.add(
        AuditRecord(action="candidate_evaluated", subject=request.evaluation_id, created_at=now)
    )
    from services.notifications.delivery import enqueue

    enqueue(session, "decision", request.evaluation_id, response)
    session.flush()
    return response

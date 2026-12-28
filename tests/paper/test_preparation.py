import json
import threading
from datetime import UTC, datetime

import httpx
import pytest
from dotenv import dotenv_values
from pydantic import SecretStr

from packages.config.settings import Settings
from packages.schemas.control_operations import MethodologyApproval
from services.paper import prepare, sources
from services.paper.schemas import ForwardProtocol, OpenAccount

NOW = datetime(2026, 12, 30, 15, tzinfo=UTC)


def test_preparation_is_pending_hash_bound_idempotent_and_does_not_invent_screening(tmp_path):
    folder = tmp_path / "setup"
    first = prepare.prepare(folder, NOW)
    assert prepare.prepare(folder) == first
    body = OpenAccount.model_validate_json((folder / "account.json").read_text())
    method = MethodologyApproval.model_validate_json(
        (folder / "methodology-proposal.json").read_text()
    )
    protocol = ForwardProtocol.model_validate_json((folder / "protocol.json").read_text())
    assert len(body.universe) == 10
    assert method.status == "PENDING"
    assert method.evidence.document_sha256 == first["review.md"]
    assert set(protocol.data_review.values()) == {first["review.md"]}
    assert not (folder / "assets.json").exists()
    (folder / "account.json").write_text("{}")
    with pytest.raises(ValueError, match="changed"):
        prepare.prepare(folder)


def test_prepare_custom_symbols_and_mismatch_guard(tmp_path):
    folder = tmp_path / "custom"
    prepare.prepare(
        folder,
        NOW,
        account_id="ftse-custom-test",
        symbols=["ODFL", "IDXX", "FAST", "CDNS", "ACME:materials"],
    )
    account = OpenAccount.model_validate_json((folder / "account.json").read_text())
    assert account.universe == {
        "ODFL": "industrials",
        "IDXX": "healthcare",
        "FAST": "industrials",
        "CDNS": "technology",
        "ACME": "materials",
    }
    assert set(account.provider_symbols) == set(account.universe)
    assert all(v == "stock" for v in account.asset_classes.values())

    # Re-running with the same symbols is idempotent
    prepare.prepare(
        folder,
        NOW,
        account_id="ftse-custom-test",
        symbols=["ODFL", "IDXX", "FAST", "CDNS", "ACME:materials"],
    )

    # Re-running with a different universe is rejected
    with pytest.raises(ValueError, match="universe differs"):
        prepare.prepare(folder, NOW, account_id="ftse-custom-test", symbols=["ODFL"])

    # Unknown bare ticker without :sector is rejected cleanly
    with pytest.raises(ValueError, match="Specify sector"):
        prepare.prepare(tmp_path / "unknown", NOW, account_id="ftse-unknown-test", symbols=["ZZZZ"])


def test_source_configuration_preserves_secrets_and_rejects_conflicts_before_writing(
    tmp_path, monkeypatch
):
    env = tmp_path / ".env"
    env.write_text("DATABASE_URL=PRIVATE-DB\nTELEGRAM_BOT_TOKEN=PRIVATE-TOKEN\n")
    settings = Settings(finnhub_api_key=SecretStr("existing"), _env_file=None)
    monkeypatch.setattr(prepare, "get_settings", lambda: settings)
    # Production cache reset is irrelevant to these isolated settings.
    prepare.get_settings.cache_clear = lambda: None
    for key in sources.PROVIDERS:
        monkeypatch.delenv(key, raising=False)
    prepare.configure(env, prompt=lambda *_: pytest.fail("Existing key must not be requested"))
    values = dotenv_values(env)
    assert values["DATABASE_URL"] == "PRIVATE-DB"
    assert values["TELEGRAM_BOT_TOKEN"] == "PRIVATE-TOKEN"
    assert all(values[k] == v for k, v in sources.PROVIDERS.items())
    monkeypatch.setenv("NEWS_PROVIDER", "another-source")
    before = env.read_bytes()
    with pytest.raises(ValueError, match="differs"):
        prepare.configure(env)
    assert env.read_bytes() == before


def test_plan_covers_every_symbol_and_year_boundary_without_broker_order_modules(tmp_path):
    folder = tmp_path / "setup"
    prepare.prepare(folder, NOW)
    account = OpenAccount.model_validate_json((folder / "account.json").read_text())
    plan = sources.jobs(account, NOW)
    assert len(plan) == 33
    assert {args[-1] for _, module, args in plan if module.endswith("acquire_fomc")} == {
        "2026",
        "2027",
    }
    assert sum(module.endswith("acquire_news") for _, module, _ in plan) == 10
    assert sum(module.endswith("acquire_earnings") for _, module, _ in plan) == 10
    assert sum(module.endswith("acquire_actions") for _, module, _ in plan) == 10
    assert all("worker" not in module and "controls" not in module for _, module, _ in plan)


def test_poll_failure_is_not_hidden_by_other_successful_sources_and_archives_are_unique(tmp_path):
    account = OpenAccount(account_id="a", mode="forward", universe={"AAPL": "technology"})
    stop = threading.Event()

    def run(command, event):
        assert event is stop
        assert "--archive" in command
        return not command[2].endswith("acquire_actions")

    first = sources.poll(account, tmp_path, stop, run=run, now=NOW)
    second = sources.poll(account, tmp_path, stop, run=run, now=NOW)
    assert first["status"] == second["status"] == "INCOMPLETE"
    assert first["results"][-1] == {"source": "actions-AAPL", "status": "FAILED"}
    assert len(list(tmp_path.glob("*/summary.json"))) == 2
    assert json.loads((tmp_path / "latest.json").read_text())["orders_submitted"] == 0


def test_local_source_lock_prevents_setup_poll_from_overlapping_a_worker(tmp_path):
    import fcntl

    account = OpenAccount(account_id="a", mode="forward", universe={"AAPL": "technology"})
    with (tmp_path / "worker.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with pytest.raises(BlockingIOError):
            sources.single_poll(account, tmp_path)
    assert not (tmp_path / "latest.json").exists()


@pytest.mark.parametrize("role", ["operator", "admin"])
def test_submit_uses_only_login_proposals_logout_and_never_approves(role, tmp_path):
    prepare.prepare(tmp_path / "setup", NOW)
    paths = []

    def handler(request):
        assert request.url.host == "example.test"
        paths.append(request.url.path)
        if request.url.path.endswith("login"):
            return httpx.Response(200, json={"user": {"role": role}, "csrf": "test-csrf"})
        assert request.headers["X-CSRF-Token"] == "test-csrf"
        assert "review" not in request.url.path and "orders" not in request.url.path
        return httpx.Response(200, json={"account_id": "a", "status": "PENDING_REVIEW"})

    if role == "operator":
        result = prepare.submit(
            tmp_path / "setup",
            "https://example.test",
            "operator@test",
            "secret",
            transport=httpx.MockTransport(handler),
        )
        assert result["status"] == "PROPOSED_PENDING_REVIEW"
        assert len(paths) == 4
    else:
        with pytest.raises(ValueError, match="operator login"):
            prepare.submit(
                tmp_path / "setup",
                "https://example.test",
                "admin@test",
                "secret",
                transport=httpx.MockTransport(handler),
            )
        assert len(paths) == 2
    assert paths[-1].endswith("logout")


def test_submit_handles_totp_challenge_and_setup_required(tmp_path):
    prepare.prepare(tmp_path / "setup", NOW)
    paths = []

    def challenge_handler(request):
        paths.append(request.url.path)
        if request.url.path.endswith("/auth/login"):
            return httpx.Response(
                200, json={"requires_totp": True, "challenge": "tok-123", "expires_in": 300}
            )
        if request.url.path.endswith("/auth/login/totp"):
            assert json.loads(request.content) == {"challenge": "tok-123", "code": "654321"}
            return httpx.Response(200, json={"user": {"role": "operator"}, "csrf": "totp-csrf"})
        assert request.headers["X-CSRF-Token"] == "totp-csrf"
        return httpx.Response(200, json={"account_id": "a", "status": "PENDING_REVIEW"})

    result = prepare.submit(
        tmp_path / "setup",
        "https://example.test",
        "operator@test",
        "secret",
        transport=httpx.MockTransport(challenge_handler),
        totp_prompt=lambda *_: "654321",
    )
    assert result["status"] == "PROPOSED_PENDING_REVIEW"
    assert paths == [
        "/api/v1/auth/login",
        "/api/v1/auth/login/totp",
        "/api/v1/paper/accounts",
        "/api/v1/paper/runs",
        "/api/v1/auth/logout",
    ]

    def setup_handler(request):
        assert request.url.path.endswith("/auth/login")
        return httpx.Response(
            200, json={"requires_totp_setup": True, "challenge": "setup-1", "expires_in": 300}
        )

    with pytest.raises(prepare.SubmissionError, match="TOTP_SETUP_REQUIRED"):
        prepare.submit(
            tmp_path / "setup",
            "https://example.test",
            "operator@test",
            "secret",
            transport=httpx.MockTransport(setup_handler),
            totp_prompt=lambda *_: pytest.fail("Should not prompt for code when setup is required"),
        )


@pytest.fixture
def api_overrides():
    return {
        "paper_trading_enabled": True,
        "paper_forward_enabled": True,
        "session_cookie_secure": False,
    }


def test_proposal_submission_against_real_api_is_pending_idempotent_and_logs_out(client, tmp_path):
    from sqlalchemy import func, select
    from sqlalchemy.orm import sessionmaker

    from services.accounts.access import password_hash
    from services.notifications.models import AccessSession, User
    from services.paper.models import PaperAccount, PaperRun

    sessions = sessionmaker(client.app.state.engine)
    with sessions.begin() as db:
        db.add(
            User(
                id="setup-operator",
                email="setup@example.test",
                password=password_hash("Setup-Password-123456"),
                role="operator",
                enabled=True,
            )
        )
    folder = tmp_path / "setup"
    prepare.prepare(folder)

    def handler(request):
        return client.request(
            request.method, str(request.url), headers=dict(request.headers), content=request.content
        )

    transport = httpx.MockTransport(handler)
    for _ in range(2):
        result = prepare.submit(
            folder,
            "https://testserver",
            "setup@example.test",
            "Setup-Password-123456",
            transport=transport,
        )
        assert result["status"] == "PROPOSED_PENDING_REVIEW"
    with sessions() as db:
        assert db.scalar(select(func.count()).select_from(PaperAccount)) == 1
        run = db.scalar(select(PaperRun))
        assert run.state["status"] == "PENDING_REVIEW"
        assert run.state["reviewed_by"] is None
        assert db.scalar(select(func.count()).select_from(AccessSession)) == 0


def test_non_private_terminal_never_falls_back_to_echoing_a_secret(monkeypatch):
    import warnings

    def fallback(*_):
        warnings.warn("Cannot hide input", prepare.getpass.GetPassWarning)
        pytest.fail("Fallback input must never run")

    monkeypatch.setattr(prepare.getpass, "getpass", fallback)
    with pytest.raises(ValueError, match="private interactive"):
        prepare.hidden("Secret: ")


def test_archive_budget_prevents_new_provider_calls_without_deleting_evidence(tmp_path):
    marker = tmp_path / "old-evidence"
    with marker.open("wb") as output:
        output.truncate(512 * 1024 * 1024)
    account = OpenAccount(account_id="a", mode="forward", universe={"AAPL": "technology"})
    with pytest.raises(ValueError, match="budget"):
        sources.poll(
            account,
            tmp_path,
            threading.Event(),
            run=lambda *_: pytest.fail("No calls over budget"),
            now=NOW,
        )
    assert marker.stat().st_size == 512 * 1024 * 1024


def test_shutdown_does_not_start_remaining_source_jobs(tmp_path):
    stop = threading.Event()
    calls = []

    def run(command, _):
        calls.append(command)
        stop.set()
        return False

    account = OpenAccount(account_id="a", mode="forward", universe={"AAPL": "technology"})
    result = sources.poll(account, tmp_path, stop, run=run, now=NOW)
    assert result["status"] == "INCOMPLETE"
    assert len(calls) == 1


@pytest.mark.parametrize("status", [401, 403, 409, 422, 429, 503])
def test_submission_errors_explain_http_status_without_echoing_response_secrets(status):
    response = httpx.Response(status, text="PRIVATE-RESPONSE-SECRET")
    with pytest.raises(prepare.SubmissionError) as caught:
        prepare.check_response(response, "accounts")
    assert f"ACCOUNTS_HTTP_{status}" in str(caught.value)
    assert "PRIVATE-RESPONSE-SECRET" not in str(caught.value)


def test_poll_reports_progress_without_provider_responses(tmp_path):
    messages = []
    account = OpenAccount(account_id="a", mode="forward", universe={"AAPL": "technology"})
    result = sources.poll(
        account, tmp_path, threading.Event(), run=lambda *_: True, now=NOW, progress=messages.append
    )
    assert result["status"] == "OBSERVATIONS_IMPORTED"
    assert messages[0].startswith("[1/6] bls:")
    assert messages[-1] == "[6/6] actions-AAPL: IMPORTED"


def test_submit_only_retry_does_not_repeat_polls_or_reconfigure_sources(
    tmp_path, monkeypatch, capsys
):
    import sys

    monkeypatch.setattr(sys, "argv", ["prepare", "--output", str(tmp_path), "--submit"])
    monkeypatch.setattr(prepare, "prepare", lambda *_: {"account.json": "hash"})
    monkeypatch.setattr(prepare, "configure", lambda *_: pytest.fail("Must not reconfigure"))
    monkeypatch.setattr(prepare, "single_poll", lambda *_: pytest.fail("Must not repoll"))
    monkeypatch.setattr("builtins.input", lambda *_: "op@example.test")
    monkeypatch.setattr(prepare, "hidden", lambda *_: "PRIVATE-PASSWORD")
    monkeypatch.setattr(prepare, "submit", lambda *_: {"status": "PROPOSED_PENDING_REVIEW"})
    prepare.main()
    output = capsys.readouterr().out
    assert "PROPOSED_PENDING_REVIEW" in output
    assert "PRIVATE-PASSWORD" not in output


def test_alternative_method_requires_fresh_account_and_preserves_legacy_drafts(tmp_path):
    proposal = prepare.ROOT / "examples/controls/ftse-assets-methodology-proposal.json"
    original = tmp_path / "original"
    first = prepare.prepare(original)
    with pytest.raises(ValueError, match="fresh account"):
        prepare.prepare(tmp_path / "bad", methodology_proposal=proposal)
    with pytest.raises(ValueError, match="fresh account"):
        prepare.prepare(
            tmp_path / "bad", methodology_proposal=proposal, account_id="largecap-forward-20261031"
        )
    alternative = tmp_path / "alternative"
    kwargs = {"methodology_proposal": proposal, "account_id": "largecap-assets-review-v2"}
    manifest = prepare.prepare(alternative, **kwargs)
    assert prepare.prepare(alternative, **kwargs) == manifest
    account = OpenAccount.model_validate_json((alternative / "account.json").read_text())
    method = MethodologyApproval.model_validate_json(
        (alternative / "methodology-proposal.json").read_text()
    )
    assert account.policy.methodology == method.methodology_id
    assert method.denominator == "total_assets" and method.status == "PENDING"
    assert method.maximum_receivables_cash_ratio is not None
    assert "365" not in (alternative / "review.md").read_text()
    assert prepare.prepare(original) == first
    with pytest.raises(ValueError, match="differs"):
        prepare.prepare(original, **kwargs)

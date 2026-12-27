"""Safe operator setup modes: mocked transport, never real Telegram requests."""

import sys
from unittest.mock import Mock

import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from services.notifications import worker
from services.notifications.models import ServiceState


class FakeTelegram:
    def __init__(self, name="halalquant_bot", webhook=""):
        self.name, self.webhook, self.calls = name, webhook, []

    def verified(self, method, payload):
        self.calls.append(method)
        if method == "getMe":
            return {"is_bot": True, "username": self.name}
        if method == "getWebhookInfo":
            return {"url": self.webhook}
        raise AssertionError("Setup must not poll updates or send messages")


def test_check_is_read_only_and_confirms_bot_without_consuming_updates(client):
    sessions = sessionmaker(client.app.state.engine)
    with sessions() as db:
        before = [(s.id, s.value) for s in db.scalars(select(ServiceState))]
    telegram = FakeTelegram()
    result = worker.check_configuration(sessions, telegram, "@halalquant_bot")
    assert result == {
        "database": "ready",
        "bot": "@halalquant_bot",
        "pending_messages": 0,
        "webhook": False,
        "messages_sent": 0,
    }
    assert telegram.calls == ["getMe", "getWebhookInfo"]
    with sessions() as db:
        assert [(s.id, s.value) for s in db.scalars(select(ServiceState))] == before


@pytest.mark.parametrize(
    "name,webhook",
    [("different_bot", ""), ("halalquant_bot", "https://example.test/private-webhook")],
)
def test_check_rejects_wrong_bot_and_webhook_without_disclosing_secrets(client, name, webhook):
    sessions = sessionmaker(client.app.state.engine)
    with pytest.raises(ValueError) as error:
        worker.check_configuration(sessions, FakeTelegram(name, webhook), "halalquant_bot")
    assert "private-webhook" not in str(error.value)


@pytest.mark.parametrize("mode", ["--check", "--link-only"])
def test_setup_modes_cannot_reach_delivery(client, monkeypatch, mode):
    engine = Mock()
    sessions = object()
    telegram = Mock()
    monkeypatch.setattr(worker, "session_factory", lambda _: (engine, sessions))
    monkeypatch.setattr(worker, "Telegram", lambda _: telegram)
    monkeypatch.setattr(worker, "check_configuration", lambda *args: {"messages_sent": 0})
    poll = Mock()
    send = Mock(side_effect=AssertionError("No sends permitted in setup mode"))
    monkeypatch.setattr(worker, "poll_links", poll)
    monkeypatch.setattr(worker, "deliver_one", send)
    monkeypatch.setattr(sys, "argv", ["worker", mode, "--once", "--expected-bot", "halalquant_bot"])
    worker.main()
    assert not send.called
    assert poll.call_count == (1 if mode == "--link-only" else 0)
    telegram.close.assert_called_once()
    engine.dispose.assert_called_once()


def test_normal_worker_mode_can_deliver_after_identity_check(client, monkeypatch):
    engine, telegram = Mock(), Mock()
    sessions = object()
    monkeypatch.setattr(worker, "session_factory", lambda _: (engine, sessions))
    monkeypatch.setattr(worker, "Telegram", lambda _: telegram)
    checks = Mock(return_value={"messages_sent": 0})
    poll, send = Mock(), Mock()
    monkeypatch.setattr(worker, "check_configuration", checks)
    monkeypatch.setattr(worker, "poll_links", poll)
    monkeypatch.setattr(worker, "deliver_one", send)
    monkeypatch.setattr(sys, "argv", ["worker", "--once", "--expected-bot", "halalquant_bot"])
    worker.main()
    checks.assert_called_once_with(sessions, telegram, "halalquant_bot")
    poll.assert_called_once_with(sessions, telegram)
    send.assert_called_once_with(sessions, telegram)
    telegram.close.assert_called_once()


def test_persistent_worker_status_is_private_and_detects_restart(client):
    import time

    from services.accounts.access import password_hash
    from services.notifications.health import heartbeat, view
    from services.notifications.models import User

    sessions = sessionmaker(client.app.state.engine)
    with sessions.begin() as db:
        db.add(
            User(
                id="status-user",
                email="status@example.test",
                password=password_hash("status-test-password"),
                role="viewer",
                enabled=True,
            )
        )
    assert client.get("/api/v1/telegram/worker-status").status_code == 401
    now = int(time.time())
    heartbeat(sessions, mode="link-only", started=True, now=now - 100)
    assert view(sessions, now)["state"] == "STALE"
    heartbeat(sessions, mode="delivery", started=True, now=now)
    result = view(sessions, now)
    assert result["state"] == "RECENT" and result["restart_observed"]
    assert result["successful_starts"] == 2 and result["mode"] == "delivery"
    assert view(sessions, now + 91)["state"] == "STALE"
    assert view(sessions, now - 10)["state"] == "CLOCK_ERROR"
    client.post(
        "/api/v1/auth/login",
        json={"email": "status@example.test", "password": "status-test-password"},
    )
    # The client fixture uses HTTP; set the cookie explicitly for this read-only route.
    cookie = client.cookies.get("hq_session")
    response = client.get(
        "/api/v1/telegram/worker-status", headers={"Cookie": "hq_session=" + cookie}
    )
    assert response.status_code == 200 and response.json()["restart_observed"]
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize(
    "kind",
    ["db", "network", "value"],
)
def test_worker_survives_transient_delivery_error(client, monkeypatch, capsys, kind):
    import httpx
    from sqlalchemy.exc import OperationalError

    error = {
        "db": OperationalError("SELECT 1", {}, Exception("db down")),
        "network": httpx.ConnectError("network down"),
        "value": ValueError("transient bad payload"),
    }[kind]
    engine, telegram = Mock(), Mock()
    sessions = object()
    monkeypatch.setattr(worker, "session_factory", lambda _: (engine, sessions))
    monkeypatch.setattr(worker, "Telegram", lambda _: telegram)
    monkeypatch.setattr(worker, "poll_links", Mock())
    monkeypatch.setattr(worker, "deliver_one", Mock(side_effect=error))
    monkeypatch.setattr(sys, "argv", ["worker", "--once"])
    worker.main()
    out = capsys.readouterr().out
    assert "Telegram delivery unavailable" in out
    assert "db down" not in out and "network down" not in out
    telegram.close.assert_called_once()
    engine.dispose.assert_called_once()

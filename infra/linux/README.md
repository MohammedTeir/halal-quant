# Linux VPS Worker Deployment Pack

Ready-to-use `systemd` and Docker Compose templates for running Halal Quant's read-only data pollers, upstream pipeline workers, and paper-forward simulator on an **always-on non-mobile Linux host** (Ubuntu 24.04 / Debian 12).

> **Safety invariants:** Every template locks `LIVE_TRADING_ENABLED=false`, runs as non-root `halal`, leaves `PAPER_TRADING_ENABLED`/`PAPER_FORWARD_ENABLED` set to `false` by default, leaves `news_worker` in dry-run mode (no `--generate`), and leaves `decisions_worker` fail-closed (`--score 0.0` → `WAIT_SIGNAL`). No real credentials are stored in this directory.

## 1. Human Actions Required Before Starting Workers

1. **Human Shariah/compliance approval:** Complete sign-off for at least one candidate in [`docs/milestone-8-reviewer-packet.md`](../../docs/milestone-8-reviewer-packet.md) and record genuine attestations via the controls API. Never add unapproved tickers to `WORKER_SYMBOLS`.
2. **Refresh methodology evidence if expired:** Check `"expires_at"` in `examples/controls/ftse-assets-methodology-proposal.json` (`2026-12-30T18:34:18Z`) before launching a 20-day run.
3. **Prepare & submit an isolated account/protocol:**
   ```bash
   uv run python -m services.paper.prepare \
     --output /var/lib/halal-quant/paper-setup \
     --account-id ftse-forward-20261228 \
     --symbols ODFL IDXX FAST CDNS \
     --methodology-proposal examples/controls/m8-pending-20261227/methodology-ftse-yasaar-draft.json \
     --submit
   ```
   With `TOTP_REQUIRED=true`, `--submit` prompts hidden for your 6-digit authenticator or recovery code via `/api/v1/auth/login/totp`.
4. **Populate private environment secrets on the host** (never commit or paste in chat):
   ```bash
   sudo mkdir -p /etc/halal-quant /var/lib/halal-quant/paper-sources
   sudo cp infra/linux/.env.workers.example /etc/halal-quant/workers.env
   sudo chown root:halal /etc/halal-quant/workers.env
   sudo chmod 640 /etc/halal-quant/workers.env
   sudo chown -R halal:halal /var/lib/halal-quant/paper-sources
   ```

## 2. Option A — `systemd` (bare-metal / VM)

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin halal || true
sudo cp infra/linux/systemd/halal-*.service /etc/systemd/system/
sudo systemctl daemon-reload

# Verify unit syntax first
systemd-analyze verify /etc/systemd/system/halal-*.service

# 1) Run a single read-only poll first to verify actions-MU (post-PR #7) and BLS HTTP 200
sudo -u halal bash -lc 'set -a && source /etc/halal-quant/workers.env && set +a && cd /opt/halal-quant && .venv/bin/python -m services.paper.sources --account-file "$PAPER_ACCOUNT_FILE" --archive "$PAPER_SOURCES_ARCHIVE" --once'

# 2) Start continuous upstream workers (news worker stays dry-run unless you add --generate)
sudo systemctl enable --now halal-sources halal-news-worker halal-signals-worker halal-decisions-worker

# 3) Run paper-worker read-only preflight before enabling PAPER_* flags or starting the service
sudo -u halal bash -lc 'set -a && source /etc/halal-quant/workers.env && set +a && cd /opt/halal-quant && .venv/bin/python -m services.paper.worker --run-id "$PAPER_RUN_ID" --check'

# 4) Only after approval + PAPER_TRADING_ENABLED=true + PAPER_FORWARD_ENABLED=true on API and host:
sudo systemctl enable --now halal-paper-worker
```

## 3. Option B — Docker Compose

```bash
# Create named volume / bind path readable by uid 10001 (halal)
docker compose -f infra/linux/docker-compose.workers.yml --env-file /etc/halal-quant/workers.env up -d sources news-worker signals-worker decisions-worker

# Only after compliance sign-off, --check pass, and PAPER_* flags=true:
docker compose -f infra/linux/docker-compose.workers.yml --env-file /etc/halal-quant/workers.env --profile paper up -d paper-worker
```

*(Note: `news-worker` skips Gemini API calls until you add `--generate`; `decisions-worker` defaults to `--score 0.0` until a calibrated score flag is explicitly configured.)*

## 4. Check Logs & Health

```bash
journalctl -u halal-sources -u halal-news-worker -u halal-signals-worker -u halal-decisions-worker -u halal-paper-worker -n 50
```

Stop any service cleanly with `sudo systemctl stop <unit>` — every worker catches `SIGTERM`/`SIGINT` and shuts down cleanly without leaving partial state.

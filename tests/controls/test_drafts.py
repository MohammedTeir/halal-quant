"""Unit tests for pending compliance review JSON draft generation."""

import hashlib
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from packages.schemas.control_operations import AssetApproval, MethodologyApproval
from services.controls.drafts import ALLOWED_SYMBOLS, FTSE_EXPECTED_SHA256, generate_drafts

NOW = datetime(2026, 12, 27, 19, 30, tzinfo=UTC)


def test_generate_drafts_validates_all_candidates_and_stays_pending(tmp_path: Path):
    manifest = generate_drafts(tmp_path, symbols=ALLOWED_SYMBOLS, valid_days=60, now=NOW)
    assert manifest["approved"] is False
    assert manifest["ftse_pdf_refreshed"] is False
    assert (tmp_path / "manifest.json").exists()

    method = MethodologyApproval.model_validate_json(
        (tmp_path / "methodology-ftse-yasaar-draft.json").read_text()
    )
    assert method.status == "PENDING"

    for sym in ALLOWED_SYMBOLS:
        path = tmp_path / f"asset-{sym.lower()}-draft.json"
        asset = AssetApproval.model_validate_json(path.read_text())
        assert asset.assessment.symbol == sym
        assert asset.assessment.status == "PENDING"
        assert asset.assessment.business_activity_pass is None
        assert asset.assessment.financial_ratios_pass is None
        assert asset.instrument.settlement_and_possession_pass is None
        assert asset.financials is not None
        assert manifest["files"][path.name] == hashlib.sha256(path.read_bytes()).hexdigest()

    # Check SNPS worst-case note & numerator stays above 5.0% until human rules on divestiture gain
    snps = AssetApproval.model_validate_json((tmp_path / "asset-snps-draft.json").read_text())
    ratio = snps.financials.impure_revenue / snps.financials.total_revenue
    assert ratio > Decimal("0.05")


def test_refresh_ftse_pdf_verifies_sha256_and_rejects_mismatch(tmp_path: Path):
    payload = b"%PDF-1.7 test-only content"
    fake_sha = hashlib.sha256(payload).hexdigest()
    assert fake_sha != FTSE_EXPECTED_SHA256

    def mismatch_handler(_request):
        return httpx.Response(200, content=payload)

    with pytest.raises(ValueError, match="SHA-256 changed"):
        generate_drafts(
            tmp_path / "mismatch",
            symbols=("ODFL",),
            refresh_ftse_pdf=True,
            now=NOW,
            transport=httpx.MockTransport(mismatch_handler),
        )

    # Matching SHA-256 updates observation/expiry window cleanly while staying PENDING
    from services.controls import drafts as drafts_mod

    def matching_handler(_request):
        return httpx.Response(200, content=payload)

    orig = drafts_mod.fetch_and_verify_ftse_pdf
    drafts_mod.fetch_and_verify_ftse_pdf = lambda url, **_kwargs: orig(
        url, expected_sha256=fake_sha, transport=httpx.MockTransport(matching_handler)
    )
    try:
        refreshed_manifest = generate_drafts(
            tmp_path / "matched",
            symbols=("ODFL",),
            valid_days=45,
            refresh_ftse_pdf=True,
            now=NOW,
        )
        assert refreshed_manifest["ftse_pdf_refreshed"] is True
        refreshed_method = MethodologyApproval.model_validate_json(
            (tmp_path / "matched" / "methodology-ftse-yasaar-draft.json").read_text()
        )
        assert refreshed_method.status == "PENDING"
        assert refreshed_method.record_id == "paper-ftse-assets-core-20261227-draft"
        assert (refreshed_method.evidence.expires_at - NOW).days == 45
    finally:
        drafts_mod.fetch_and_verify_ftse_pdf = orig


def test_generate_drafts_rejects_invalid_valid_days(tmp_path: Path):
    with pytest.raises(ValueError, match="valid_days"):
        generate_drafts(tmp_path, symbols=("ODFL",), valid_days=0, now=NOW)
    assert not (tmp_path / "manifest.json").exists()
    assert list(tmp_path.iterdir()) == []

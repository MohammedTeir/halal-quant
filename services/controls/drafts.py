"""Generate validated PENDING control review drafts from archived primary SEC reports.

Every emitted file keeps status="PENDING" and all *_pass flags set to null.
This helper never approves an asset, methodology, or paper run.
"""

import argparse
import hashlib
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import httpx

from packages.schemas.control_operations import AssetApproval, FinancialScreen, MethodologyApproval
from packages.schemas.controls import AssetScreen, ControlEvidence, InstrumentReview

ROOT = Path(__file__).resolve().parents[2]
BATCH1_REPORT = ROOT / "reports/milestone8-new-candidates-screen-2026-12-27.json"
BATCH2_REPORT = ROOT / "reports/milestone8-deep-screen-batch2-2026-12-27.json"
FTSE_PROPOSAL = ROOT / "examples/controls/ftse-assets-methodology-proposal.json"
DEFAULT_SYMBOLS = ("ODFL", "IDXX", "FAST", "CDNS")
ALLOWED_SYMBOLS = ("ODFL", "IDXX", "FAST", "CDNS", "CTAS", "SNPS")
FTSE_EXPECTED_SHA256 = "cb8273205a1276489fa2f984424c33d50cba3f5b56f5886c5b57a19d641cc021"
MAX_PDF_BYTES = 20 * 1024 * 1024

SECTORS = {
    "ODFL": "industrials",
    "IDXX": "healthcare",
    "FAST": "industrials",
    "CDNS": "technology",
    "CTAS": "industrials",
    "SNPS": "technology",
}

UNIT_SCALE = {
    "USD_thousands": Decimal(1000),
    "USD_millions": Decimal(1000000),
}


def _d(raw) -> Decimal:
    return Decimal(str(raw))


def _load_report_entries() -> dict[str, dict]:
    entries: dict[str, dict] = {}
    b1 = json.loads(BATCH1_REPORT.read_text())
    for item in b1["primary_10q_deep_reviews"]:
        entries[item["symbol"]] = item
    b2 = json.loads(BATCH2_REPORT.read_text())
    for item in b2["primary_filing_deep_reviews"]:
        entries[item["symbol"]] = item
    return entries


def _financials_usd(item: dict) -> tuple[FinancialScreen, str]:
    sym = item["symbol"]
    scale = UNIT_SCALE[item["units"]]
    v = item["values"]
    if sym == "ODFL":
        return (
            FinancialScreen(
                denominator="total_assets",
                denominator_value=_d(v["total_assets"]) * scale,
                debt=_d(v["mapped_carrying_debt_senior_notes_current"]) * scale,
                interest_assets=_d(v["cash_and_cash_equivalents"]) * scale,
                receivables_cash=(
                    _d(v["cash_and_cash_equivalents"]) + _d(v["customer_receivables_net"])
                )
                * scale,
                total_revenue=_d(v["revenue_9m_2026"]) * scale,
                impure_revenue=_d(v["interest_income_9m_2026"]) * scale,
            ),
            "All values in USD (from 10-Q USD thousands). Debt uses mapped carrying debt; total-liabilities upper bound is 20.7359% < 33.333%.",
        )
    if sym == "IDXX":
        return (
            FinancialScreen(
                denominator="total_assets",
                denominator_value=_d(v["total_assets"]) * scale,
                debt=_d(v["mapped_carrying_debt_total"]) * scale,
                interest_assets=_d(v["cash_and_cash_equivalents"]) * scale,
                receivables_cash=(
                    _d(v["cash_and_cash_equivalents"]) + _d(v["accounts_receivable_net"])
                )
                * scale,
                total_revenue=_d(v["revenue_9m_2026"]) * scale,
                impure_revenue=(
                    _d(v["interest_income_9m_2026"]) + _d(v["gain_on_equity_investment_9m_2026"])
                )
                * scale,
            ),
            "All values in USD (from 10-Q USD thousands). Debt includes $474M credit facility line; impure_revenue conservatively includes equity investment gain.",
        )
    if sym == "FAST":
        return (
            FinancialScreen(
                denominator="total_assets",
                denominator_value=_d(v["total_assets"]) * scale,
                debt=_d(v["mapped_debt_current_plus_lt"]) * scale,
                interest_assets=_d(v["cash_and_cash_equivalents"]) * scale,
                receivables_cash=(
                    _d(v["cash_and_cash_equivalents"]) + _d(v["accounts_receivable_net"])
                )
                * scale,
                total_revenue=_d(v["net_sales_9m_2026"]) * scale,
                impure_revenue=_d(v["interest_income_9m_2026"]) * scale,
            ),
            "All values in USD (from 10-Q USD millions). Total-liabilities upper bound is 24.4831% < 33.333%.",
        )
    if sym == "CDNS":
        return (
            FinancialScreen(
                denominator="total_assets",
                denominator_value=_d(v["total_assets"]) * scale,
                debt=_d(v["mapped_debt_total"]) * scale,
                interest_assets=_d(v["cash_and_cash_equivalents"]) * scale,
                receivables_cash=(_d(v["cash_and_cash_equivalents"]) + _d(v["receivables_net"]))
                * scale,
                total_revenue=_d(v["total_revenue_9m_2026"]) * scale,
                impure_revenue=(
                    _d(v["interest_income_9m"])
                    + _d(v["gain_on_investments_9m"])
                    + _d(v["gain_nqdc_trust_9m"])
                    + _d(v["other_income_net_9m"])
                )
                * scale,
            ),
            "All values in USD (from 10-Q USD thousands). impure_revenue conservatively charges all 9M non-operating items (2.8696% <= 5.0%).",
        )
    if sym == "CTAS":
        return (
            FinancialScreen(
                denominator="total_assets",
                denominator_value=_d(v["total_assets"]) * scale,
                debt=_d(v["mapped_debt_current_plus_lt"]) * scale,
                interest_assets=(
                    _d(v["cash_and_cash_equivalents"]) + _d(v["investments_noncurrent"])
                )
                * scale,
                receivables_cash=(
                    _d(v["cash_and_cash_equivalents"]) + _d(v["accounts_receivable_net"])
                )
                * scale,
                total_revenue=_d(v["total_revenue_3m_2026_08_31"]) * scale,
                impure_revenue=_d(v["interest_income_3m"]) * scale,
            ),
            "CONDITIONAL — verify FY26 10-K accrued liabilities, Investments ($448.9M), $500M notional interest-rate locks, and pending ~$5.5B UniFirst merger financing before approval.",
        )
    if sym == "SNPS":
        # Exact FY26 Note 18 thousands: 72,766 + 44,583 + 21,895 + 425,406 = 564,650 (5.7771% > 5.0%)
        return (
            FinancialScreen(
                denominator="total_assets",
                denominator_value=_d(v["total_assets"]) * scale,
                debt=_d(v["mapped_debt_total"]) * scale,
                interest_assets=_d(v["cash_st_inv_incl_restricted"]) * scale,
                receivables_cash=(
                    _d(v["cash_st_inv_incl_restricted"]) + _d(v["accounts_receivable_net"])
                )
                * scale,
                total_revenue=_d(v["total_revenue_fy26"]) * scale,
                impure_revenue=Decimal(564650000),
            ),
            "CONDITIONAL — worst-case impure_revenue includes gross $425,406k Processor IP divestiture gain and $44,583k deferred-comp asset gain (5.7771% > 5.0%; net divestiture 5.3177%; excl. divestiture 1.4246%; excl. both 0.9685%).",
        )
    raise ValueError(f"Unsupported symbol: {sym}")


def build_asset_draft(
    symbol: str,
    *,
    now: datetime,
    valid_days: int = 60,
    methodology_id: str = "paper-ftse-assets-core-v1",
    entries: dict[str, dict] | None = None,
) -> AssetApproval:
    if not 1 <= valid_days <= 180:
        raise ValueError("valid_days must be between 1 and 180")
    data = entries if entries is not None else _load_report_entries()
    sym = symbol.upper()
    if sym not in data:
        raise ValueError(f"Unknown candidate symbol: {sym}")
    item = data[sym]
    filing = item["filing"]
    evidence = ControlEvidence(
        evidence_id=f"sec-{sym.lower()}-{filing['report_date']}",
        provider="sec_edgar",
        document_sha256=filing["sha256"],
        observed_at=now,
        recorded_at=now,
        effective_at=now,
        expires_at=now + timedelta(days=valid_days),
    )
    financials, basis_note = _financials_usd(item)
    open_items = "; ".join(item.get("open_human_review_items", []))
    note = (
        f"DRAFT PENDING HUMAN REVIEW — not approved. {item['company']} ({sym}) {filing['form']} "
        f"period {filing['report_date']} (accession {filing['accession']}). {basis_note}"
    )
    if open_items:
        note = f"{note} Open items: {open_items}"
    note = note[:4000]
    return AssetApproval(
        record_id=f"asset-{sym.lower()}-{filing['report_date']}-draft",
        sector=SECTORS[sym],
        assessment=AssetScreen(
            symbol=sym,
            asset_class="stock",
            status="PENDING",
            methodology=methodology_id,
            evidence=evidence,
            purification_guidance=(
                "Pending human Shariah/compliance review. Confirm FTSE Yasaar v4.6 §4.4 "
                "dividend purification applicability and exact ratio before approving."
            ),
            business_activity_pass=None,
            financial_ratios_pass=None,
        ),
        instrument=InstrumentReview(
            symbol=sym,
            asset_class="stock",
            kind="equity",
            evidence=evidence,
            settlement_and_possession_pass=None,
        ),
        financials=financials,
        note=note,
        references=(filing["url"],),
    )


def fetch_and_verify_ftse_pdf(
    url: str, *, expected_sha256: str = FTSE_EXPECTED_SHA256, transport=None
) -> str:
    with (
        httpx.Client(timeout=30, follow_redirects=True, transport=transport) as client,
        client.stream("GET", url) as response,
    ):
        if response.status_code != 200:
            raise ValueError(f"FTSE PDF fetch returned HTTP {response.status_code}")
        chunks = bytearray()
        for chunk in response.iter_bytes():
            chunks.extend(chunk)
            if len(chunks) > MAX_PDF_BYTES:
                raise ValueError("FTSE PDF exceeded maximum size limit")
    if not bytes(chunks[:5]).startswith(b"%PDF-"):
        raise ValueError("Downloaded FTSE resource is not a PDF document")
    digest = hashlib.sha256(chunks).hexdigest()
    if digest != expected_sha256:
        raise ValueError(
            f"FTSE PDF SHA-256 changed ({digest} != {expected_sha256}); inspect rule changes manually before drafting"
        )
    return digest


def build_methodology_draft(
    *,
    now: datetime,
    valid_days: int = 60,
    refresh_pdf: bool = False,
    transport=None,
) -> tuple[MethodologyApproval, bool]:
    if not 1 <= valid_days <= 180:
        raise ValueError("valid_days must be between 1 and 180")
    base = MethodologyApproval.model_validate_json(FTSE_PROPOSAL.read_text())
    pdf_url = str(base.references[0])
    doc_sha = base.evidence.document_sha256
    refreshed = False
    if refresh_pdf:
        doc_sha = fetch_and_verify_ftse_pdf(pdf_url, expected_sha256=doc_sha, transport=transport)
        refreshed = True
    evidence = (
        ControlEvidence(
            evidence_id=base.evidence.evidence_id,
            provider=base.evidence.provider,
            document_sha256=doc_sha,
            observed_at=now,
            recorded_at=now,
            effective_at=now,
            expires_at=now + timedelta(days=valid_days),
        )
        if refreshed
        else base.evidence
    )
    record_id = (
        f"paper-ftse-assets-core-{now.strftime('%Y%m%d')}-draft" if refreshed else base.record_id
    )
    return (
        base.model_copy(
            update={
                "record_id": record_id,
                "status": "PENDING",
                "evidence": evidence,
            }
        ),
        refreshed,
    )


def generate_drafts(
    output_dir: Path,
    *,
    symbols: list[str] | tuple[str, ...] = DEFAULT_SYMBOLS,
    valid_days: int = 60,
    refresh_ftse_pdf: bool = False,
    now: datetime | None = None,
    transport=None,
) -> dict:
    ts = (now or datetime.now(UTC)).astimezone(UTC)
    entries = _load_report_entries()
    methodology, pdf_refreshed = build_methodology_draft(
        now=ts, valid_days=valid_days, refresh_pdf=refresh_ftse_pdf, transport=transport
    )
    output_dir.mkdir(parents=True, exist_ok=True)
    written: dict[str, str] = {}

    def save(name: str, payload: dict) -> None:
        encoded = (json.dumps(payload, indent=2) + "\n").encode()
        (output_dir / name).write_bytes(encoded)
        written[name] = hashlib.sha256(encoded).hexdigest()

    save("methodology-ftse-yasaar-draft.json", methodology.model_dump(mode="json"))
    for raw_sym in symbols:
        sym = raw_sym.upper()
        asset = build_asset_draft(
            sym,
            now=ts,
            valid_days=valid_days,
            methodology_id=methodology.methodology_id,
            entries=entries,
        )
        save(f"asset-{sym.lower()}-draft.json", asset.model_dump(mode="json"))

    manifest = {
        "generated_at": ts.isoformat(),
        "approved": False,
        "ftse_pdf_refreshed": pdf_refreshed,
        "files": written,
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("data/review-drafts"))
    parser.add_argument(
        "--symbols",
        nargs="+",
        default=list(DEFAULT_SYMBOLS),
        choices=list(ALLOWED_SYMBOLS),
    )
    parser.add_argument("--valid-days", type=int, default=60)
    parser.add_argument(
        "--refresh-ftse-pdf",
        action="store_true",
        help="Re-download and verify the official FTSE Yasaar v4.6 PDF SHA-256 before refreshing timestamps",
    )
    args = parser.parse_args()
    try:
        manifest = generate_drafts(
            args.output,
            symbols=args.symbols,
            valid_days=args.valid_days,
            refresh_ftse_pdf=args.refresh_ftse_pdf,
        )
    except (ValueError, OSError, httpx.HTTPError) as exc:
        parser.exit(1, f"Draft generation failed: {exc}\n")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()

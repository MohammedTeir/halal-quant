# Milestone 8 Human Reviewer Decision Packet (2026-12-27)

> **Status:** `PENDING_REVIEW` — **no company is approved**, no attestation has been submitted, and `LIVE_TRADING_ENABLED=false` stays locked. This packet consolidates primary SEC filings already verified under `paper-ftse-assets-core-v1` (FTSE Yasaar v4.6 static financial core), plus deeper footnote findings for `CTAS` and `SNPS`, so a human Shariah/compliance reviewer can verify and record genuine decisions without re-hunting filings.

## 1. Six-Company Screening Matrix (All `PENDING_REVIEW`)

| Symbol | Primary Filing | Period End | Raw HTM SHA-256 | Debt / Assets (mapped / upper bound, `< 33.333%`) | Cash+ / Assets (mapped / extreme, `< 33.333%`) | AR+Cash / Assets (`< 50.0%`) | Non-Op Income / Rev (`<= 5.0%`) | Triage |
|---|---|---|---|---:|---:|---:|---:|---|
| **`ODFL`** | `10-Q` (filed `2026-11-04`) | `2026-09-30` | `da003bf89446a977044c2a4c4c2b0b4915f0ab2970221aa4be261b676aa348c4` | `0.3393%` / **`20.7359%`** | `7.9099%` / **`14.6157%`** | **`18.3990%`** | **`0.1984%`** (9M int.) | Strong candidate |
| **`IDXX`** | `10-Q` (filed `2026-11-02`) | `2026-09-30` | `9e17e67c9b38d02a73f7e3a7353464d855a27593a19ca4995b664ebe5f2cbbc1` | `22.8986%` / **`27.6500%`** | `5.3286%` / **`29.4083%`** | **`21.9399%`** | **`0.1924%`** (9M int. + eq. gain) | Strong candidate |
| **`FAST`** | `10-Q` | `2026-09-30` | `360c3b6f5bdd8b077d4403dba0b2fc87301297273db73d15f7c3b93ac5af25a6` | `1.8200%` / **`24.4831%`** | `3.8567%` / **`10.2250%`** | **`33.2539%`** | **`0.0610%`** (9M int.) | Strong candidate |
| **`CDNS`** | `10-Q` | `2026-09-30` | `c7585ef6d3af90618af280ea0ec5ff396cdf80b1a786b1a55c68e2195eb3509d` | `21.5402%` / **`27.7602%`** | `11.8777%` / **`20.8931%`** | **`20.9624%`** | **`2.8696%`** (9M all non-op) | Strong candidate |
| **`CTAS`** | `10-Q` | `2026-08-31` | `061868b6a1309cb321ccf1d14702515c29f375d12662b229eace2760ba0b42c6` | `22.8002%` / pending accrued-liab. note | `6.5004%` / **`13.6795%`** | **`17.1897%`** | **`0.0879%`** (3M int.) | Conditional |
| **`SNPS`** | `10-K` (KPMG-audited) | `2026-10-31` | `a6c44012cd629f050671151c8e7bf0209b742a0da7e5fb53ab4803bc4761a2fd` | `20.8618%` / **`24.0327%`** | `7.4966%` / **`12.7317%`** | **`11.4607%`** | `0.9685%`–`5.7771%`* | Conditional |

Full ratios and accession numbers are archived in [`reports/milestone8-new-candidates-screen-2026-12-27.json`](../reports/milestone8-new-candidates-screen-2026-12-27.json) and [`reports/milestone8-deep-screen-batch2-2026-12-27.json`](../reports/milestone8-deep-screen-batch2-2026-12-27.json). *(`SNPS` income range depends on divestiture-gain and deferred-compensation treatment; see Section 2.)*

## 2. Deep Footnote Findings — `CTAS` and `SNPS`

### `CTAS` (Cintas Corporation, `10-Q 2026-08-31`)
- **Note 10 (`Segment Information`):** `All Other` (\$330,728k, `11.0%` of \$3,013,981k Q1 revenue) consists strictly of **Fire Protection Services** (\$252,289k, `8.4%`) and **Uniform Direct Sales** (\$78,439k, `2.6%`), alongside Uniform Rental and Facility Services (`76.1%`) and First Aid and Safety Services (`12.9%`). No financial-services or prohibited segments appear in Note 10.
- **Note 7 (`Debt, Derivatives and Hedging Activities`):** All reported debt is fixed-rate Senior Notes (`3.70%` due 2027, `4.20%` due 2028, `4.00%` due 2032, `6.15%` due 2037; net carrying value \$999,291k current + \$1,429,554k LT = \$2,428,845k), with **zero commercial paper and zero revolver borrowings** on the \$2.0B credit facility at Aug 31, 2026. Note also **\$500.0M notional interest-rate lock derivatives** carried at \$120,980k fair value in `Prepaid expenses and other current assets` (Note 4 / Note 7) for reviewer awareness.
- **Note 3 (`Leases`):** Operating lease liabilities are \$58,370k current + \$224,159k LT. No finance lease balance appears on the condensed balance sheet.
- **Note 8 (`Income Taxes`) & unresolved 10-Q items:** Only \$56.3M of LT `Accrued liabilities` (\$540,918k) is identified in this 10-Q (unrecognized tax benefits). Neither the remaining \$484.6M LT / \$841.2M current `Accrued liabilities` nor **`Investments` (\$448,875k)** is itemized in Note 4 or elsewhere in this 10-Q — **verify in the FY26 10-K** before assuming zero borrowings or permissible investment holdings.
- **Material M&A risk — UniFirst acquisition:** Under the March 10, 2026 Merger Agreement, Cintas agreed to acquire UniFirst for approximately **\$5.5 billion** (**\$155.00 cash + 0.7720 CTAS shares** per UniFirst share). Q1 included \$15.7M transaction expenses (\$14.4M operating, \$1.3M financing fees in interest expense). Financing a substantial cash portion with new debt could push post-close debt/assets above `33.333%`; verify financing commitments and regulatory status before approving for a multi-week run.

### `SNPS` (Synopsys, Inc., `10-K 2026-10-31`, KPMG-audited)
- **Note 18 / `Assets Held for Sale` (`Processor IP Solutions` divestiture):** On June 1, 2026, Synopsys sold its **Processor IP Solutions** business (Design IP segment) to GlobalFoundries Inc. for **\$443.3M cash consideration**, derecognizing \$17.9M net assets (incl. \$38.0M goodwill) and recording a **\$425,406k gross pre-tax gain** (`$425.4M`). Divestiture-related expenses were \$44.9M, yielding a **net pre-tax gain of \$380.5M**. (FY25 also included a \$548.9M Optical Solutions Group divestiture gain and \$51.4M building sale gain.)
- **FY26 Non-Operating Income / Total Revenue (`$9,773,958k`) sensitivity:**

  | Treatment | Numerator (`$k`) | Ratio (`<= 5.0%`) | Outcome vs. `5.0%` |
  |---|---:|---:|---|
  | Interest income only | `72,766` | **`0.7445%`** | Below `5.0%` |
  | Interest + `Other, net` (`21,895`) | `94,661` | **`0.9685%`** | Below `5.0%` |
  | Above + deferred-comp asset gains (`44,583`, offset in opex — zero net income effect per MD&A) | `139,244` | **`1.4246%`** | Below `5.0%` |
  | Above + **net** divestiture gain (`380,506`) | `519,750` | **`5.3177%`** | **Exceeds `5.0%`** |
  | Above + **gross** divestiture gain (`425,406`) | `564,650` | **`5.7771%`** | **Exceeds `5.0%`** |

  *(`FX loss` `$(795)k` and `Loss on sale of strategic investments` `$(9,662)k` are negative and excluded from income totals. `Other, net` `+$21,895k` is not further disaggregated in Note 18.)*
- **Restricted cash (`$4.7M`):** MD&A Liquidity states it is primarily associated with deposits for **office leases and employee loan programs**.
- **Cash equivalents & short-term investments (`$3.6B`):** taxable money market mutual funds, time deposits, and U.S. government securities/obligations.

## 3. Human Reviewer Sign-Off Checklist

Before changing any record from `PENDING_REVIEW` to `APPROVED` in the controls API (`services/controls/store.py`):

- [ ] **Strongest initial candidates (`ODFL`, `IDXX`, `FAST`, `CDNS`):** confirm §4.3.1 business activity for each selected symbol, plus:
  - `ODFL`: FY25 10-K check of `Other assets` (\$287,952k) and `Other expense, net` (\$3,599k debit).
  - `IDXX`: Instrument Rental Arrangements (sales-type lease interest) and `Equity investments` (\$29,047k / \$4,703k gain).
  - `FAST`: FY25 10-K breakdown of `Other assets` (\$134.1M).
  - `CDNS`: Note 12 investment activity and NQDC trust securities (\$88.6M + \$8.6M gains), plus confirming AP/accrued liabilities contain no borrowings.
- [ ] **`CTAS` (only if included):** FY26 10-K breakdown of `Accrued liabilities` and `Investments` (\$448.9M), interest-rate lock derivative policy, and pending \$5.5B UniFirst financing impact.
- [ ] **`SNPS` (only if included):** Shariah ruling on Processor IP Solutions one-time divestiture gain (`0.9685%`–`1.4246%` excl. vs `5.3177%` net / `5.7771%` gross), `Other, net` (\$21.9M), and employee loan program restricted cash (\$4.7M).
- [ ] **Methodology proposal freshness warning:** `examples/controls/ftse-assets-methodology-proposal.json` carries `"expires_at": "2026-12-30T18:34:18.989509Z"`. A freshly verified `PENDING` bundle (live FTSE Yasaar v4.6 PDF SHA-256 `cb8273205a1276489fa2f984424c33d50cba3f5b56f5886c5b57a19d641cc021` confirmed on `2026-12-27`, valid 60 days) is ready in [`examples/controls/m8-pending-20261227/`](../examples/controls/m8-pending-20261227/), or regenerate anytime via:
  ```bash
  uv run python -m services.controls.drafts --output data/review-drafts --symbols ODFL IDXX FAST CDNS --refresh-ftse-pdf
  ```
  Upload edited drafts directly in the dashboard at **`/reviews/`** using a **`reviewer`** role login (no `curl` required).
- [ ] **Create fresh isolated account/protocol:** `prepare.py` requires **both** `--account-id <fresh-id>` and a fresh `--output <dir>` when passing `--methodology-proposal`, plus `--symbols` so the immutable account contains only your approved tickers instead of the legacy `AAPL`–`MU` draft:
  ```bash
  uv run python -m services.paper.prepare \
    --output data/paper-setup-ftse-v1 \
    --account-id ftse-forward-20261228 \
    --symbols ODFL IDXX FAST CDNS \
    --methodology-proposal examples/controls/m8-pending-20261227/methodology-ftse-yasaar-draft.json
  ```
  *(Add `--submit` only after human review; with `TOTP_REQUIRED=true`, `prepare.py` now prompts hidden for your 6-digit authenticator or recovery code via `/api/v1/auth/login/totp`.)*
- [ ] **Host & paper flags:** Deploy workers using [`infra/linux/README.md`](../infra/linux/README.md), verify `actions-MU` and BLS HTTP 200 on the Linux host, and only then enable `PAPER_TRADING_ENABLED=true` and `PAPER_FORWARD_ENABLED=true` while keeping `LIVE_TRADING_ENABLED=false`.

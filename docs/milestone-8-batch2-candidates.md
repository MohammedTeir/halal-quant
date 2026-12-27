# Milestone 8 Batch 2 Deep Screening — `FAST`, `CTAS`, `CDNS`, `SNPS` (2026-12-27)

> **Status:** `PENDING_REVIEW` — **no company is approved** and virtual entries remain blocked. Follows the initial `ODFL` and `IDXX` proofs in [`milestone-8-new-candidates-screen.md`](milestone-8-new-candidates-screen.md) under the unchanged FTSE Yasaar v4.6 static financial core (`paper-ftse-assets-core-v1`).

Machine-readable accession numbers, URLs, SHA-256 hashes, and exact `Decimal` ratios live in [`reports/milestone8-deep-screen-batch2-2026-12-27.json`](../reports/milestone8-deep-screen-batch2-2026-12-27.json).

## Primary SEC Filing Comparison

| Metric (Threshold) | `FAST` (10-Q `2026-09-30`) | `CDNS` (10-Q `2026-09-30`) | `CTAS` (10-Q `2026-08-31`) | `SNPS` (10-K `2026-10-31`) |
|---|---:|---:|---:|---:|
| **Filing SHA-256** | `360c3b6f5bdd8b07...` | `c7585ef6d3af9061...` | `061868b6a1309cb3...` | `a6c44012cd629f05...` |
| **Debt / Assets (mapped)** (`< 33.333%`) | `1.8200%` | `21.5402%` | `22.8002%` | `20.8618%` |
| **Debt / Assets (upper bound)** (`< 33.333%`) | **`24.4831%`** *(all liab.)* | **`27.7602%`** *(+ other LT liab.)* | Pending `Accrued liab.` note* | **`24.0327%`** *(enclosure)* |
| **Cash+ / Assets (mapped)** (`< 33.333%`) | `3.8567%` | `11.8777%` | `6.5004%` | `7.4966%` *(incl. `\$4.7M` restr.)* |
| **Cash+ / Assets (extreme bound)** (`< 33.333%`) | **`10.2250%`** | **`20.8931%`** | **`13.6795%`** | **`12.7317%`** |
| **AR + Cash / Assets** (`< 50.0%`) | **`33.2539%`** | **`20.9624%`** | **`17.1897%`** | **`11.4607%`** |
| **Income / Revenue** (`<= 5.0%`) | **`0.0610%`** *(9M int.)* | **`2.8696%`** *(9M all non-op)* | **`0.0879%`** *(3M int.)* | `1.4252%` excl. / **`5.7776%`** incl. divestiture* |
| **Finance-lease / restr.-cash hits** | `0` / `0` | `0` / `0` | `0` / `0` | `0` / `\$4.7M` |
| **Triage Verdict** | **Strong candidate** | **Strong candidate** | Conditional* | Conditional* |

## Open Human Reviewer Items (Before Any Approval)
- **`FAST` (Fastenal Company):** confirm §4.3.1 business activity (industrial/MRO distribution) and FY25 10-K breakdown of `Other assets` (`\$134.1M`).
- **`CDNS` (Cadence Design Systems):** inspect Note 12 investment activity and NQDC trust securities (`\$88.6M + \$8.6M` gains; even fully charged, `2.8696% <= 5.0%`), confirm AP/accrued liabilities contain no borrowings, and confirm §4.3.1 EDA software classification.
- **`CTAS` (Cintas Corporation):** *conditional* — adding 100% of current/LT `Accrued liabilities` (`\$1,382.1M`) exceeds `33.333%`; verify footnote composition has no borrowings/finance leases, classify `Investments` (`\$448.9M`), and confirm `Other` (`\$719.2M`) segment activity.
- **`SNPS` (Synopsys, Inc., KPMG-audited 10-K):** *conditional* — FY26 includes a `\$425.4M` `Gain on divestitures`. Excluded yields `1.4252% <= 5.0%`; charged yields **`5.7776% > 5.0%`**. Human Shariah reviewer must classify the divested business and treatment of one-time divestiture gains, plus `Other, net` (`\$21.9M`) and deferred-comp assets (`\$44.6M`).

## Combined Research Pool Summary (Not Approved)
Across both batches, **4 strong candidates** pass all four FTSE Yasaar v4.6 static financial core bounds conservatively (`ODFL`, `IDXX`, `FAST`, `CDNS`), plus **2 conditional candidates** (`CTAS`, `SNPS`). None is approved until a distinct human compliance reviewer completes §4.3.1 and footnote sign-off in `services/controls/store.py`.

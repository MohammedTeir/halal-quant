# Milestone 8 New Candidate Screening — December 27, 2026

> **Status:** `PENDING_REVIEW` — **no company is approved** and virtual entries remain blocked. This expands the earlier 10-ticker screen (3 failures + 7 `INSUFFICIENT_EVIDENCE` in [`milestone-8-completion-readiness.md`](milestone-8-completion-readiness.md)) under the unchanged FTSE Yasaar v4.6 static financial core (`paper-ftse-assets-core-v1`).

Machine-readable receipts, CIKs, accession numbers, SHA-256 hashes, and exact `Decimal` ratios live in [`reports/milestone8-new-candidates-screen-2026-12-27.json`](../reports/milestone8-new-candidates-screen-2026-12-27.json).

## 1. Initial SEC `companyfacts` Triage (16 US Large-Caps)

Triage only — automated `companyfacts` tags can miss non-standard balance-sheet lines (for example, IDEXX's separate `Credit Facility` line of `$474M`). Only primary 10-Q HTML filings in Section 2 are authoritative.

| Symbol | Form | Period End | Assets (\$M) | Mapped Debt % | Total Liab % | Cash+Sec % | AR+Cash % | Initial Note |
|---|---|---|---:|---:|---:|---:|---:|---|
| **ODFL** | 10-Q | 2026-09-30 | 5,894.2 | 0.34% | **20.74%** | 7.91% | 18.40% | Deep-reviewed below (`LIAB_ENCL_PASS`) |
| **IDXX** | 10-Q | 2026-09-30 | 3,707.1 | 10.11%* | 49.58% | 5.33% | 21.94% | Deep-reviewed below (*missed `$474M` facility in XBRL triage) |
| **FAST** | 10-Q | 2026-09-30 | 5,494.4 | 1.82% | — | 3.86% | 33.25% | Candidate for next primary 10-Q pass |
| **CTAS** | 10-Q | 2026-08-31 | 10,652.7 | 22.80% | — | 2.29% | 17.19% | Candidate for next primary 10-Q pass (`0.09%` int/rev) |
| **CDNS** | 10-Q | 2026-09-30 | 12,224.8 | 20.31% | — | 13.06% | 20.96% | Candidate for next primary 10-Q pass (`0.80%` int/rev) |
| **SNPS** | 10-K | 2026-10-31 | 48,073.9 | 20.86% | 36.33% | 7.49% | 11.46% | Candidate for next primary 10-K pass |
| **LIN** | 10-Q | 2026-09-30 | 88,075.0 | 25.04% | 53.45% | 4.48% | 10.83% | Candidate (check industrial gas/finance footnotes) |
| **NOW** | 10-Q | 2026-09-30 | 31,830.0 | 23.64% | 58.86% | 21.89% | 14.52% | Candidate (verify `1.91%` int/rev & leases) |
| **AMAT** | 10-K | 2026-10-25 | 45,400.0 | 14.17% | 42.50% | 31.05% | 35.76% | Near 33.333% cash ceiling |
| **KLAC** | 10-Q | 2026-09-30 | 18,404.7 | 31.10% | 64.56% | 8.32% | 25.02% | Near 33.333% debt ceiling |
| **SYK** | 10-Q | 2026-09-30 | 47,247.0 | 31.60% | 50.35% | 6.92% | 14.74% | Near 33.333% debt ceiling |
| **LRCX** | 10-Q | 2026-09-27 | 26,353.1 | 0.00% | 47.22% | 28.22% | 49.69% | Near 50.0% AR+cash ceiling |
| **ETN** | 10-Q | 2026-09-30 | 57,452.0 | **35.00%** | — | 1.42% | 13.36% | Static debt threshold exceeded (`>= 33.333%`) |
| **SHW** | 10-Q | 2026-09-30 | 26,961.4 | **35.02%** | — | 0.98% | 14.33% | Static debt threshold exceeded (`>= 33.333%`) |
| **FTNT** | 10-Q | 2026-09-30 | 11,942.8 | 4.16% | 81.19% | **35.75%** | 43.64% | Static cash+sec threshold exceeded (`>= 33.333%`) |
| **ISRG** | 10-Q | 2026-09-30 | 19,349.1 | 0.00% | 16.70% | **35.15%** | 24.29% | Static cash+sec threshold exceeded (`>= 33.333%`) |

## 2. Primary SEC 10-Q Deep Reviews (Conservative Upper Bounds)

Both filings below were downloaded directly from `www.sec.gov`, hashed (SHA-256 in the JSON report), and checked line-by-line on their condensed consolidated balance sheets, income statements, and key debt/asset notes.

| Metric (FTSE Yasaar v4.6 Static Core) | Threshold | `ODFL` (10-Q `2026-09-30`, filed `2026-11-04`) | `IDXX` (10-Q `2026-09-30`, filed `2026-11-02`) |
|---|---|---:|---:|
| **Filing SHA-256** | — | `da003bf89446a977...` | `9e17e67c9b38d02a...` |
| **Assets (`\$k`)** | — | `5,894,180` | `3,707,109` |
| **Debt / Assets** (mapped) | `< 33.333%` | `0.3393%` (`\$19,998k`) | `22.8986%` (`\$848,877k` incl. `$474M` facility) |
| **Debt / Assets** (upper bound) | `< 33.333%` | **`20.7359%`** (all liabilities `\$1,222,214k`) | **`27.6500%`** (enclosure `\$1,025,016k` incl. `$6,236k` supplier fin.) |
| **Cash + Interest Items / Assets** (mapped) | `< 33.333%` | `7.9099%` (`\$466,224k`) | `5.3286%` (`\$197,536k`, `>99%` bank deposits) |
| **Cash + Interest Items / Assets** (extreme bound) | `< 33.333%` | **`14.6157%`** (adds 100% other rec., prepaids, other assets) | **`29.4083%`** (adds 100% other current & LT assets) |
| **AR + Cash / Assets** | `< 50.0%` | **`18.3990%`** (`18.7922%` w/ other rec.) | **`21.9399%`** (`31.3518%` w/ all contract assets) |
| **9M 2026 Revenue (`\$k`)** | — | `4,479,426` | `3,571,642` |
| **Interest (+ equity gain) / Revenue** | `<= 5.0%` | **`0.1984%`** (`\$8,889k` interest) | **`0.1924%`** (`\$2,170k` interest + `\$4,703k` equity gain) |
| **Remaining 5% Headroom (`\$k`)** | — | `215,082.30` | `171,709.10` |

### Open Human Reviewer Items (Before Any Approval)
- **`ODFL` (Old Dominion Freight Line, Inc.):**
  1. Check FY25 10-K footnote breakdown of `Other assets` (`\$287,952k`) and `Other expense, net` (`\$3,599k` debit) for any COLI, investee income, or gross non-operating gains.
  2. Complete §4.3.1 business-activity sign-off (general common-carrier less-than-truckload freight).
- **`IDXX` (IDEXX Laboratories, Inc.):**
  1. Complete §4.3.1 business-activity sign-off on veterinary diagnostics (including the Livestock, Poultry and Dairy segment; diagnostics are not pork food production).
  2. Review the Instrument Rental Arrangements note (sales-type leases) for any imputed customer financing interest.
  3. Classify `Equity investments` (`\$29,047k`) and `Gain on equity investment` (`\$4,703k`); even fully charged as non-compliant, combined income is `0.1924% <= 5.0%`.

## 3. Next Steps Once Human Reviewer Approves >= 1 Candidate

1. Record genuine reviewer attestations via the authenticated controls API (`services/controls/store.py`) — never fabricate approvals or modify the existing immutable `paper-equity-screen-proposal-v1` account in place.
2. Create a fresh isolated forward account and protocol with `services/paper/prepare.py --methodology-proposal examples/controls/ftse-assets-methodology-proposal.json` restricted to the approved symbol subset (`ODFL` and/or `IDXX`, or any subsequent approved candidate from `FAST`/`CTAS`/`CDNS`/`SNPS`).
3. Ensure continuous upstream data/signal/classification/decision producers are active (see [`milestone-8-forward-operations.md`](milestone-8-forward-operations.md#continuous-pipeline-gaps)) before starting the 20-session / 20-day forward acceptance run.

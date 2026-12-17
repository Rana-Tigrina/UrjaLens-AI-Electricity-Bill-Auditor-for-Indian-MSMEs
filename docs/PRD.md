# UrjaLens product requirements

## 1. Problem and audience

A small workshop receives a monthly electricity bill with energy, wheeling, demand and time-of-day charges. The owner sees a payable amount. The accounts lead needs to know which lines can be reconciled and what to ask the utility when a line differs. The operations lead needs a rough, reproducible estimate before investigating a change in shift timing.

This is a portfolio release built around that workflow. Initial validation uses public utility references and synthetic bills. User interviews, adoption and realised savings are future measurements.

## 2. Product promise

In one session, turn an eligible bill into a short review with three tariff-backed charge comparisons and, when the bill supplies enough time-of-day data, a modelled saving for moving part of evening consumption into daytime hours. Every figure must be traceable to reviewed values and a source or formula.

## 3. Release scope

| Area | Release scope |
| --- | --- |
| Coverage | MSEDCL, Maharashtra, LT V(B) general industry above 20 kW, billed in kVAh, one ordinary utility-supplied cycle within 1 April 2026–31 March 2027 |
| Intake | English text-layer or scanned PDF, JPEG/PNG photo, or manual entry. Automatic extraction targets a known MSEDCL layout and the bundled examples |
| Audit | Base energy, wheeling and demand charge using the bill's billed demand. The result shows billed, expected, variance, calculation and regulatory source |
| Scenario | Peak-to-daytime load shift using the two signed per-kVAh adjustments printed on the same bill. Four slot quantities must reconcile to the billed quantity |
| Outputs | In-browser report and a downloadable JSON record. Includes the inputs, extraction evidence, formulas, results, sources and scenario assumptions |
| Privacy | Bill bytes and results stay in browser memory. No account, upload endpoint, analytics or bill history |

Release exclusions include other tariffs and years, mixed-use or net-metered bills, open access, partial/cross-order billing, demand-floor validation, FAC, taxes, excess demand, incentives, bill-total certification and equipment-level savings. Lower peak charges do not imply lower energy use. Estimate currency is INR.

## 4. Primary flows

1. **Try the example.** Open the app on the synthetic audit. See an energy variance, two matching charges, and a scenario that can be adjusted. Review the inputs and download the same example as a PDF.
2. **Review a bill.** Choose a local file. Its values appear alongside page and text evidence where available. Confirm the account category, billing dates, kVAh basis and source amounts. Fill in missing values or correct ambiguous ones. Run the audit explicitly.
3. **Enter values manually.** Start with a blank form and transcribe only the required fields. Optional time-of-day data can be added without blocking the audit.
4. **Investigate a difference.** See the line, expected arithmetic, the signed variance and a suggested question for the utility. Download the evidence record for further review.
5. **Explore a schedule change.** Enter a transferable quantity within the available evening consumption. Compare the daytime and peak adjustments. Confirm practical feasibility with the plant team.

## 5. Functional acceptance

| ID | Acceptance |
| --- | --- |
| P1 | A synthetic bill with a ₹750 base energy variance shows ₹750 above expected, and the wheeling and demand rows match. |
| P2 | Each charge result exposes its calculation basis and tariff source. A below-expected line is described in the correct direction. |
| P3 | An unsupported utility, tariff, energy basis or billing period produces an actionable validation message and no comparison. A charge variance never substitutes for a whole-bill judgement. |
| P4 | Extraction is editable and requires explicit review. Missing, conflicting or invalid candidates are visible and can be entered manually. |
| P5 | The estimate is unavailable if the slot quantities do not reconcile or the printed rates are missing. A shift larger than available peak consumption produces a clear validation message. |
| P6 | A report is reproducible from its export. Changing reviewed inputs clears the prior result until the audit is rerun. |
| P7 | The primary workflow works with a keyboard and on a phone. Upload failures leave a clear path to manual entry. |

## 6. Pilot criteria

Measure time from document selection to reviewed report, correction rate per field and false flags per eligible bill using consented, de-identified examples. Compare audited lines against an independently prepared reference sheet. Before broadening tariff coverage, review edge cases and version changes with a billing specialist. Treat scheduling feasibility and realised savings as separate outcomes.

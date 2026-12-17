# UrjaLens system requirements

## R1. Tariff eligibility and authority

The first version represents the FY 2026–27 MSEDCL LT V Industry above 20 kW row for a general industrial connection. Use the distinct component rates from [MERC Case 75 of 2025, 25 March 2026, p. 95](https://www.mahadiscom.in/wp-content/uploads/2026/12/Rates-Order_75-of-2025_25032026.pdf#page=2). Energy is ₹7.66/kVAh, wheeling is ₹1.52/kVAh and demand is ₹420/kVA/month. The displayed aggregate in that table is rounded from underlying figures. Use the separately published component rates individually, as on the [utility's public example](https://www.mahadiscom.in/wp-content/uploads/2026/12/ltip-2612-for-web.pdf#page=2).

Require the utility, category and kVAh basis to be confirmed. Require valid, ordered calendar dates in the same tariff version. The start is the first billed day and the end is inclusive. Restrict the first release to ordinary whole monthly cycles as confirmed by the reviewer. Coverage excludes mixed use, metering arrangements or tariff exceptions requiring their own rules.

The rate record has an ID, effective range, scope, unit rates and source metadata. Review regulatory amendments before adding or extending a version.

## R2. Reviewed input contract

| Field | Unit and rules |
| --- | --- |
| Utility, category, unit, eligibility | Explicit structured selections. The reviewer confirms ordinary monthly cycle and no special arrangements |
| Supply load | Positive kW above 20. The reviewer verifies the applicable load basis from the bill |
| Service period | Calendar dates in ISO format, editable using date controls |
| Billed units, billed demand | Nonnegative kVAh and kVA, respectively, up to three decimal places |
| Printed base energy, wheeling, demand | Individual line totals in nonnegative INR, up to two decimal places |
| Optional ToD inputs | Four nonnegative kVAh quantities. Signed daytime and evening INR/kVAh rates to four decimal places |
| Provenance | Accepted value, origin (demo, document or reviewer), candidate and its page/line evidence when available |

Keep raw form strings until validation. Support plain decimals and correctly grouped Indian or international thousands. Enforce a maximum magnitude of 10 million per unsigned numeric field and ₹100/kVAh per signed rate to catch implausible entries and keep arithmetic bounded. Blank and zero are distinct.

## R3. Reconciliation and decision states

1. Validate the reviewed values. Use scaled integers for quantity, rates and money. Round half away from zero to the nearest paise after each charge multiplication.
2. Calculate expected energy as billed kVAh × 766 paise/kVAh, wheeling as billed kVAh × 152 paise/kVAh, and demand as billed kVA × 42,000 paise/kVA/month.
3. Compare signed billed minus expected. Variances within ₹1.00 per line are marked within tolerance. This is a product tolerance for rounding and small presentation differences.
4. Show each formula and signed difference. Separate above-expected and below-expected findings. Sum only the three audited lines for any subtotal. Flag review even when offsetting differences cancel in the subtotal. The report uses the billed demand field as provided, without attempting to derive the contractual demand floor or verify the meter.
5. Provide no result for invalid or unsupported required fields. When the optional data is missing or invalid the three-line audit can still run.

## R4. Time-of-day scenario

The [review order's generic ToD table, pp. 76–77](https://test.mahadiscom.in/wp-content/uploads/2026/07/Tariff-Order_Case-No.-75-of-2025-dated-25th-March-2026.pdf#page=77) lists a peak percentage that differs from the rate printed on [MSEDCL's public industrial example](https://www.mahadiscom.in/wp-content/uploads/2026/12/ltip-2612-for-web.pdf#page=2). This version does not adjudicate the difference. The scenario uses the bill's two explicit rates, independently of the regulatory arithmetic, and makes this boundary visible.

Require all four standard slots (00–06, 06–09, 09–17, 17–24) to sum to the billed kVAh within 1 kVAh. Daytime must be cheaper than the peak slot. Treat a bill spanning the October or April seasonal change as ineligible for the estimate. Require move quantity between zero and peak slot kVAh inclusive. Calculate the modelled reduction as shifted kVAh × (peak adjustment − daytime adjustment), rounded once to paise. Keep total kVAh and demand constant. The result excludes taxes, operational costs and other bill adjustments, and does not assert that any equipment can be rescheduled. Do not annualise one bill by default.

## R5. Document intake and privacy

Accept a single PDF, PNG or JPEG of up to 10 MB, with up to four PDF pages. Use native PDF text before OCR. Render pages without usable text and run English OCR locally. Limit image size used for OCR. Retain page/line evidence in memory. Use conservative layout and label matching. Reject conflicting values per field, and require explicit human review for every completed audit. Unreadable pages, encrypted PDFs and unfamiliar formats fall back to manual entry. Release old workers and document resources after processing. Ignore stale extraction results after a new session starts.

Serve worker and OCR model assets from the application origin. Keep source data in memory and export only on user action. Exclude source document bytes and filenames from exports. Include snippets relevant to reviewed audit fields only. Use DOM text nodes for extracted values. PDF files are read for text or rasterised to a canvas without building an interactive PDF viewer. Treat extensions, file signatures and worker output as untrusted input.

## R6. Architecture and report contract

A static web application hosts three boundaries: document reading, reviewed form state and pure audit functions. The calculator can run independently of the UI and document reader. Export JSON includes schema version, tariff record, reviewed inputs and their provenance, the line results, audit tolerances and optional scenario. Export monetary values as integer paise with explicit units in the field names. Retain no cross-session state.

Browser workers and a static asset bundle avoid a bill-processing backend. Local OCR can take longer on older phones and leaves the reviewer in control. A hosted LLM would introduce extra network exposure and variable numeric output. Explicit label matching and plain-language templates keep the first release reproducible.

## R7. Verification

Automated checks cover matching and mismatching lines, sign and rounding, rate boundaries, missing values, invalid slot totals, scenario bounds, parsing conflicts and noisy formats. Compare the calculator against the public utility example cited in R1. Browser verification covers demo, PDF import, scan/photo import, manual edits, invalid files, export and responsive layout. A synthetic demo must disclose its origin. No extraction accuracy or business outcome claims are implied by the verification set.

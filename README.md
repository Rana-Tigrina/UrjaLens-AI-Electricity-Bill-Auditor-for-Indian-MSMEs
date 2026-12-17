# UrjaLens

UrjaLens helps a small industrial business check three lines on an electricity bill and estimate the effect of moving some evening usage into the daytime tariff window. It is a browser application for **MSEDCL LT V(B) general industrial bills above 20 kW in FY 2026–27**.

## Run locally

Use Node.js 22.12 or later, or Node.js 24 LTS.

```sh
npm ci
npm run dev
```

Open the local URL printed by the dev server. Use `npm test` for the test suite and `npm run build` to generate the deployable static site in `dist/`. Run `npm run preview` after building to view the production output locally.

## Walk through the demo

1. Start with the synthetic workshop bill. The base energy charge shows a **₹750.00 difference**. The tool calculates ₹32,172.00 from 4,200 kVAh × ₹7.66 and compares it with the printed ₹32,922.00. Wheeling and demand match.
2. Change **Energy to shift** from 300 to 600 kVAh. The modelled bill reduction goes from **₹919.20 to ₹1,838.40** using the two printed time-of-day adjustments. Demand and total energy stay constant.
3. Download the [synthetic demo PDF](public/urjalens-synthetic-bill.pdf) from the footer and upload it back to see editable candidates with page evidence. Confirm the eligibility statement and run the audit. Export the result as JSON to inspect the reviewed inputs and arithmetic.

## Engineering decisions

- **Keep the bill on the device.** PDF text is read first. Scans and photos use English OCR in a browser worker. The worker and model are served from the app origin. Bills and audit state live in browser memory until the tab closes or reloads.
- **Give the reviewer control over uncertain values.** Extraction proposes fields with short evidence snippets. Ambiguous candidates require review. For the published utility layout, billing period, tariff basis and applicable load may need manual confirmation, especially when load is printed in HP.
- **Calculate each charge explicitly.** The tariff version controls eligibility. Integer arithmetic gives repeatable paise rounding, and each charge carries its own variance and source. [MERC tariff order, p. 95](https://www.mahadiscom.in/wp-content/uploads/2026/12/Rates-Order_75-of-2025_25032026.pdf#page=2)
- **Use bill rates for the load-shift estimate.** The generic time-of-day table and MSEDCL’s example bill show different peak adjustments. The scenario takes the two rates as printed on that bill and checks that the four usage quantities reconcile. [MERC time-of-day table](https://test.mahadiscom.in/wp-content/uploads/2026/07/Tariff-Order_Case-No.-75-of-2025-dated-25th-March-2026.pdf#page=77) · [MSEDCL example bill](https://www.mahadiscom.in/wp-content/uploads/2026/12/ltip-2612-for-web.pdf#page=2)

The release covers base energy, wheeling and billed-demand charges. Tariff eligibility and the arithmetic are scoped to an ordinary monthly bill. The demand-floor calculation, special metering arrangements, taxes, subsidies and the payable total are outside that scope. A bill-based estimate still needs a plant feasibility check before a shift changes.

## Project documents

- [Product requirements](docs/PRD.md)
- [System requirements and technical specification](docs/REQUIREMENTS.md)

The demo bill can be regenerated with `node scripts/generate-demo-bill.js`. Tests cover the public reference arithmetic, the synthetic discrepancy, decimal rounding, tariff eligibility, slot reconciliation and field extraction with ambiguous and split rows.

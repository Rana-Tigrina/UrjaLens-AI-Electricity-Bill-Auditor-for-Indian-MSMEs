# UrjaLens

UrjaLens is an electricity bill auditor for Indian MSMEs. The main workflow supports **BSES Rajdhani Power Limited (BRPL) standard LT industrial kVAh bills in Delhi**. Upload a bill, check the extracted values, and compare supported charges with the DERC tariff. The original MSEDCL pilot remains available at `/maharashtra.html`.

## Run locally

Requires Python 3.12 and Node.js 22.12 or newer. With [uv](https://docs.astral.sh/uv/):

```sh
uv venv --python 3.12
uv pip install -r requirements.txt
npm ci
npm run build
.venv/bin/python -m uvicorn urjalens.api:app --host 127.0.0.1 --port 8000
```

Open [UrjaLens](http://127.0.0.1:8000/) or the [API documentation](http://127.0.0.1:8000/docs). For frontend development, start `npm run dev` in another terminal while FastAPI runs on port 8000.

Docling downloads public layout and OCR model files the first time it reads a document. Inference runs on the machine serving FastAPI. The application stores the uploaded file in a temporary directory for conversion and deletes it after the request. The browser review form may need manual entry for unclear fields or layouts outside the supported label patterns.

Gemini is optional. Set `GEMINI_API_KEY` in the FastAPI process environment, restart the server and select **Explain with Gemini**. Set `GEMINI_MODEL` if your account uses a different model. The request contains public clause summaries. The audit, exact figures and draft remain available through the local workflow without a key.

## Delhi demo

1. Load the synthetic August 2026 industrial bill. UrjaLens recomputes **₹32,550** in base energy charges from 4,200 kVAh at ₹7.75. The synthetic bill prints ₹33,300, a **₹750 difference**. Fixed demand and the supplied summer ToD amount reconcile.
2. Open **Review inputs**. Model a 300 kVAh shift from peak to 04:00–10:00 for **₹930** in ToD savings, or to 10:00–14:00 at the normal energy rate for **₹465**. These are the published summer windows. [DERC tariff schedule, note 3](https://www.derc.gov.in/sites/default/files/Press%20Release%202022%20Eng%2030.09.2021.pdf#page=6)
3. Review the separate contract-demand, power-factor and Scope 2 scenarios. The demo uses 12 monthly demand peaks, a measured 30 kW operating point and 3,500 kWh of active grid import. These scenarios have individual assumptions and can overlap.
4. Review the clause references and download the editable CGRF draft for the overbilled line. Fill in the relevant particulars and attach the bill and calculation before filing. [DERC Forum and Ombudsman Regulations, regulation 29](https://www.derc.gov.in/sites/default/files/DERC-forum%20and%20Omb%20regs%202024.pdf#page=23)
5. Download the [synthetic Delhi bill](public/urjalens-delhi-demo.pdf), upload it, check the page evidence and run the audit. Enter scenario inputs separately when they are unavailable on the bill.

## Coverage and architecture

- **Deterministic tariff engine.** Python decimal arithmetic rounds each monetary line to integer paise. It covers base energy, fixed demand, excess-demand surcharge and the summer ToD adjustment. This profile accepts reviewed full calendar months from October 2021 through November 2026, sanctioned loads of 11–100 kVA, demand values in kVA and standard BRPL supply. Confirm the tariff version printed on the bill. Fuel adjustments, taxes, other surcharges, subsidies and payable totals have no comparison in this profile. [BRPL’s currently published schedule](https://www.bsesdelhi.com/web/brpl/currently-applicable-tariff-schedule) · [DERC Supply Code](https://www.derc.gov.in/gazettenotifications/delhi-electricity-regulatory-commission-supply-code-and-performance-standards)
- **Operational estimates.** Contract demand uses the observed peak plus 15% scenario headroom and the 60% regulatory floor. The PF model estimates an indicative kVAr requirement from measured kW and lagging PF. A separate energy scenario holds kWh constant and calculates kVAh at a target average billing PF. The Scope 2 estimate applies CEA’s FY 2023–24 grid intensity to imported kWh as a historical proxy. [Electrical Installation Guide](https://www.electrical-installation.org/enwiki/How_to_determine_the_optimum_level_of_compensation%3F) · [CEA Annual Report 2024–25, §2.11.1](https://www.cea.nic.in/api/dashboardReports/view-pdf/en/62d073ce-f773-469e-acc7-366113cbbd5f#page=28)
- **Cited explanations.** LangGraph runs calculation, ChromaDB retrieval and report assembly. The local index embeds a curated corpus of authoritative rule summaries. The app attaches source links and assembles the grievance draft directly from the calculated findings. Gemini can rewrite the retrieved rule explanations on request.

## Tests

```sh
npm test
.venv/bin/python -m unittest discover -s test -p 'test_*.py'
npm run build
```

Regenerate the Delhi fixture with `node scripts/generate-demo-bill.js --delhi`. The [product requirements](docs/PRD.md) and [system requirements](docs/REQUIREMENTS.md) describe the original Maharashtra pilot.

"""Reviewed rule and procedure summaries with their official references."""

SCHEDULE = "https://www.derc.gov.in/sites/default/files/Press%20Release%202022%20Eng%2030.09.2021.pdf"
SUPPLY_CODE = "https://www.derc.gov.in/gazettenotifications/delhi-electricity-regulatory-commission-supply-code-and-performance-standards"

CLAUSES = {
    "energy": {
        "label": "DERC tariff schedule, industrial row 3",
        "url": f"{SCHEDULE}#page=5",
        "summary": "Standard industrial energy is ₹7.75 per metered kVAh. The same row sets the fixed-demand rate at ₹250 per kVA per month.",
    },
    "fixed": {
        "label": "DERC tariff schedule, note 2, and Supply Code regs. 2(16), 2(21)",
        "url": f"{SCHEDULE}#page=6",
        "related_url": SUPPLY_CODE,
        "summary": "Billing demand is the higher of the measured maximum and the contractual demand, or sanctioned demand when no contract value exists. Contract demand has a floor of 60% of sanctioned load.",
    },
    "excess": {
        "label": "DERC tariff schedule, note 2",
        "url": f"{SCHEDULE}#page=6",
        "summary": "The excess above the applicable contract or sanctioned demand attracts an extra 30% of the fixed rate for that cycle.",
    },
    "tod": {
        "label": "DERC tariff schedule, note 3, May–September",
        "url": f"{SCHEDULE}#page=6",
        "summary": "The summer peak periods are 14:00–17:00 and 22:00–01:00, with a 20% surcharge. The 04:00–10:00 slot has a 20% rebate. The normal energy rate applies during the remaining hours.",
    },
    "pf": {
        "label": "Electrical Installation Guide, optimum level of compensation",
        "url": "https://www.electrical-installation.org/enwiki/How_to_determine_the_optimum_level_of_compensation%3F",
        "summary": "Preliminary reactive compensation can be estimated from the real load and the difference between the tangents of the existing and target power-factor angles. Installation design depends on measurements at the site.",
    },
    "carbon": {
        "label": "CEA Annual Report 2024–25, §2.11.1, FY 2023–24 grid factor",
        "url": "https://www.cea.nic.in/api/dashboardReports/view-pdf/en/62d073ce-f773-469e-acc7-366113cbbd5f#page=28",
        "summary": "The FY 2023–24 weighted average Indian grid intensity, including renewables, is 0.727 kg CO₂ per kWh. Use metered active energy for a location-based CO₂ estimate.",
    },
    "cgrf": {
        "label": "DERC Forum and Ombudsman Regulations 2024, regs. 27 and 29",
        "url": "https://www.derc.gov.in/sites/default/files/DERC-forum%20and%20Omb%20regs%202024.pdf#page=23",
        "summary": "The Forum handles grievances for the relevant licensee. Regulation 29 covers referral after the licensee's grievance process and allows consumers to approach the appropriate Forum directly.",
    },
}

# Additional public context that can match different findings under the same topic.
RETRIEVAL_CONTEXT = [
    ("energy-metering", "energy", "DERC tariff schedule note 18. Use the kVAh registered by the meter over the billing cycle when the energy rate is specified per kVAh."),
    ("fixed-contract", "fixed", "DERC Supply Code regulation 2(21). Contract demand in the supply agreement is subject to the minimum share of sanctioned load."),
    ("fixed-comparison", "fixed", "DERC Supply Code regulation 2(16). Compare the maximum metered demand with contract demand, using sanctioned demand only if the agreement has no contract demand."),
    ("tod-eligibility", "tod", "DERC tariff schedule note 3. In the non-domestic category, ToD applies when sanctioned load or metered maximum demand meets the specified threshold."),
    ("cgrf-redressal", "cgrf", "DERC Forum and Ombudsman Regulations 2024 regulation 29. The licensee grievance process provides for referral to the appropriate Forum if its response is unsatisfactory or delayed."),
]

"""Deterministic calculations for a standard BRPL LT industrial cycle."""

import calendar
from datetime import date
from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

from .sources import CLAUSES

D = Decimal
ENERGY_RATE = D("7.75")
FIXED_RATE = D("250")
EXCESS_RATE = FIXED_RATE * D(".30")
TOD_DELTA = ENERGY_RATE * D(".20")
GRID_FACTOR = D(".727")
TARIFF_ID = "DERC-BRPL-INDUSTRIAL-2021-09-30"
Money = Annotated[Decimal, Field(ge=0, le=10_000_000, decimal_places=2)]
SignedMoney = Annotated[Decimal, Field(ge=-10_000_000, le=10_000_000, decimal_places=2)]
Quantity = Annotated[Decimal, Field(ge=0, le=10_000_000, decimal_places=3)]
Factor = Annotated[Decimal, Field(ge=Decimal(".1"), le=1, decimal_places=3)]


class Bill(BaseModel):
    model_config = ConfigDict(extra="forbid")

    utility: Literal["BRPL"]
    category: Literal["Industrial LT"]
    start: date
    end: date
    reviewed: StrictBool
    total_kvah: Quantity
    sanctioned_kva: Quantity
    contract_kva: Quantity | None = None
    measured_kva: Quantity
    billed_energy: Money
    billed_fixed: Money
    billed_excess: Money | None = None
    peak_kvah: Quantity | None = None
    offpeak_kvah: Quantity | None = None
    normal_kvah: Quantity | None = None
    billed_tod: SignedMoney | None = None
    shift_kvah: Quantity | None = None
    shift_destination: Literal["offpeak", "daylight"] = "offpeak"
    history_kva: list[Quantity] | None = Field(default=None, min_length=12, max_length=12)
    import_kwh: Quantity | None = None
    active_kw: Quantity | None = None
    current_pf: Factor | None = None
    target_pf: Factor | None = None
    target_billing_pf: Factor | None = None

    @model_validator(mode="after")
    def verify_inputs(self):
        if not self.reviewed:
            raise ValueError("Confirm the reviewed bill and tariff eligibility.")
        if not date(2021, 10, 1) <= self.start <= self.end <= date(2026, 12, 17):
            raise ValueError("Use a billing period from 1 October 2021 through 17 December 2026.")
        if (self.start.year, self.start.month) != (self.end.year, self.end.month) or (
            self.start.day != 1 or self.end.day != calendar.monthrange(self.end.year, self.end.month)[1]
        ):
            raise ValueError("Use one full calendar month.")
        if not D("11") <= self.sanctioned_kva <= 100:
            raise ValueError("This profile covers sanctioned load from 11 to 100 kVA.")
        if self.contract_kva is not None and not self.sanctioned_kva * D(".60") <= self.contract_kva <= self.sanctioned_kva:
            raise ValueError("Contract demand must be 60–100% of sanctioned load. Leave blank when no contract demand exists.")
        tod = (self.peak_kvah, self.offpeak_kvah, self.normal_kvah)
        if any(value is not None for value in (*tod, self.billed_tod, self.shift_kvah)):
            if self.start.month not in range(5, 10):
                raise ValueError("The published peak and rebate audit covers May through September.")
            if None in tod or sum(tod, D(0)) != self.total_kvah:
                raise ValueError("Enter all three ToD usage totals. They must add up to metered kVAh.")
            if self.shift_kvah is not None and self.shift_kvah > self.peak_kvah:
                raise ValueError("The shift cannot be larger than metered peak usage.")
        pf = (self.active_kw, self.current_pf, self.target_pf)
        if any(value is not None for value in pf):
            if None in pf or self.active_kw == 0 or self.current_pf >= self.target_pf:
                raise ValueError("Enter measured active load and a higher target power factor.")
        if self.import_kwh is not None and self.import_kwh > self.total_kvah:
            raise ValueError("Metered kWh cannot exceed kVAh for the same grid-import interval.")
        if self.target_billing_pf is not None and (
            not self.import_kwh or not self.total_kvah or self.import_kwh >= self.total_kvah * self.target_billing_pf
        ):
            raise ValueError("For a billing PF scenario, enter positive grid import and a target above metered kWh ÷ kVAh.")
        return self


def paise(amount: Decimal) -> int:
    return int((amount * 100).quantize(D(1), ROUND_HALF_UP))


def bill_line(key, label, billed, expected, formula):
    expected_paise = paise(expected)
    billed_paise = None if billed is None else paise(billed)
    delta = None if billed_paise is None else billed_paise - expected_paise
    status = "missing" if delta is None else "match" if abs(delta) <= 100 else "review"
    return {
        "id": key, "label": label, "billed_paise": billed_paise,
        "expected_paise": expected_paise, "delta_paise": delta,
        "status": status, "formula": formula,
        "source": CLAUSES[key],
    }


def audit_bill(bill: Bill) -> dict:
    agreement = bill.contract_kva if bill.contract_kva is not None else bill.sanctioned_kva
    demand = max(agreement, bill.measured_kva)
    excess = max(D(0), bill.measured_kva - agreement)

    lines = [
        bill_line("energy", "Base energy", bill.billed_energy, bill.total_kvah * ENERGY_RATE,
                  f"{bill.total_kvah} kVAh × ₹{ENERGY_RATE}"),
        bill_line("fixed", "Fixed demand", bill.billed_fixed, demand * FIXED_RATE,
                  f"max({agreement}, {bill.measured_kva}) kVA × ₹{FIXED_RATE}"),
    ]
    if excess or bill.billed_excess is not None:
        lines.append(bill_line("excess", "Excess demand surcharge", bill.billed_excess,
                               excess * EXCESS_RATE, f"{excess} kVA × ₹{EXCESS_RATE:.2f}"))
    opportunities = []

    if bill.peak_kvah is not None:
        peak = paise(bill.peak_kvah * TOD_DELTA)
        rebate = paise(bill.offpeak_kvah * TOD_DELTA)
        lines.append(bill_line("tod", "Net time-of-day adjustment", bill.billed_tod,
                               D(peak - rebate) / 100,
                               f"({bill.peak_kvah} peak − {bill.offpeak_kvah} off-peak) kVAh × ₹{TOD_DELTA:.2f}"))
        if bill.shift_kvah is not None:
            window = "04:00–10:00 off-peak" if bill.shift_destination == "offpeak" else "10:00–14:00 daytime at the normal rate"
            new_peak = paise((bill.peak_kvah - bill.shift_kvah) * TOD_DELTA)
            new_offpeak = bill.offpeak_kvah + (bill.shift_kvah if bill.shift_destination == "offpeak" else 0)
            saving = peak - rebate - (new_peak - paise(new_offpeak * TOD_DELTA))
            opportunities.append({
                "id": "tod", "label": "Peak load shift", "saving_paise": saving,
                "detail": f"Move {bill.shift_kvah} kVAh to {window}. The model holds total kVAh and demand constant.",
            })

    if bill.history_kva is not None:
        highest = max(*bill.history_kva, bill.measured_kva)
        candidate = max(highest * D("1.15"), bill.sanctioned_kva * D(".60")).to_integral_value(ROUND_CEILING)
        feasible = bill.contract_kva is not None and candidate < bill.contract_kva
        opportunities.append({
            "id": "fixed", "label": "Contract demand", "saving_paise": paise((agreement - candidate) * FIXED_RATE) if feasible else 0,
            "detail": (
                f"Model {candidate} kVA using the recorded peak of {highest} kVA, 15% headroom, and the regulatory floor. Confirm future loads and any contract change with BRPL."
                if feasible else "The supplied demand history and headroom do not support a lower existing contract demand."
            ),
        })

    if bill.active_kw is not None:
        current_tangent = (1 - bill.current_pf ** 2).sqrt() / bill.current_pf
        target_tangent = (1 - bill.target_pf ** 2).sqrt() / bill.target_pf
        kvar = bill.active_kw * (current_tangent - target_tangent)
        opportunities.append({
            "id": "pf", "label": "Power-factor correction",
            "value": f"{kvar.quantize(D('.1'), ROUND_HALF_UP)} kVAr",
            "detail": f"Preliminary reactive compensation at {bill.active_kw} kW, from {bill.current_pf} to {bill.target_pf} lagging PF. An electrical engineer should verify harmonic conditions and equipment sizing.",
        })

    if bill.target_billing_pf is not None:
        projected_kvah = bill.import_kwh / bill.target_billing_pf
        opportunities.append({
            "id": "energy", "label": "Power-factor energy scenario",
            "saving_paise": paise(bill.total_kvah * ENERGY_RATE) - paise(projected_kvah * ENERGY_RATE),
            "detail": f"At {bill.target_billing_pf} average billing PF, holding {bill.import_kwh} kWh constant yields "
                      f"{projected_kvah:.2f} kVAh. This models the base energy line only.",
        })

    if bill.import_kwh is not None:
        co2 = (bill.import_kwh * GRID_FACTOR).quantize(D(".1"), ROUND_HALF_UP)
        opportunities.append({
            "id": "carbon", "label": "Scope 2 grid CO₂", "value": f"{co2} kg CO₂",
            "detail": f"{bill.import_kwh} kWh × {GRID_FACTOR} kg CO₂/kWh, using the CEA FY 2023–24 location-based grid factor as a historical proxy.",
        })

    for item in opportunities:
        item["source"] = CLAUSES[item["id"]]
    return {"tariff": TARIFF_ID, "lines": lines, "opportunities": opportunities, "tolerance_paise": 100}

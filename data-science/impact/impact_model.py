"""
ReStocka impact model: turns leftover outcomes into kg, meals, money and CO2e, with cited factors.

Inputs  : ../data/raw/pilot_outcomes.csv, ../data/raw/products.csv, ../models/metrics.json
Outputs : impact_results.json (every number used in IMPACT_ASSESSMENT.md) and figures in ../figures/

Run: python impact_model.py
"""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

HERE = Path(__file__).parent
ROOT = HERE.parent
SHORT_TON_KG = 907.185

# ---------------------------------------------------------------- emission factors (kg CO2e per kg)
# Production footprint, global mean, farm to retail. Poore & Nemecek (2018), Science 360:987-992,
# via Our World in Data "Greenhouse gas emissions per kilogram of food product" (2010 data, CC BY 4.0).
PRODUCTION = {
    "bread": ("Wheat & Rye", 1.57),
    "pastry": ("Wheat & Rye", 1.57),
    "tomato": ("Tomatoes", 2.09),
    "vegetables": ("Other Vegetables", 0.53),
    "fruit": ("Bananas", 0.86),
    "prepared_meal": ("Rice", 4.45),
    "dairy": ("Milk", 3.15),
}
# Net landfilling emissions, US EPA WARM v16 (Dec 2023), Food Waste chapter, Exhibit 1-10/1-46,
# MTCO2e per short ton, national-average US landfill (includes some gas capture, so a conservative
# stand-in for Lagos dumpsites, which have none).
LANDFILL_PER_SHORT_TON = {
    "bread": ("Bread", 0.99),
    "pastry": ("Bread", 0.99),
    "tomato": ("Fruits and Vegetables", 0.23),
    "vegetables": ("Fruits and Vegetables", 0.23),
    "fruit": ("Fruits and Vegetables", 0.23),
    "prepared_meal": ("Food Waste (all)", 0.50),
    "dairy": ("Dairy Products", 0.48),
}
COMPOST_NET_PER_SHORT_TON = -0.15  # WARM v16 Exhibit 1-43, food waste composting (net)

# Share of the production footprint credited when leftovers are eaten by people (they replace
# food that would otherwise have been bought and produced). Low / central / high scenarios.
DISPLACEMENT = {"low": 0.0, "central": 0.5, "high": 1.0}
MEAL_KG = 0.42  # one meal = 420 g of food (convention used by WRAP and the app)
SURPLUS_PRICE_SHARE = 0.55  # buyers pay ~55% of the normal price (from the simulator)


def landfill(cat: str) -> float:
    return LANDFILL_PER_SHORT_TON[cat][1] / SHORT_TON_KG * 1000


def factor(cat: str, route: str, scenario: str) -> float:
    """kg CO2e avoided per kg of leftover that takes `route` instead of going to a dumpsite."""
    if route == "binned":
        return 0.0
    base = landfill(cat)
    if route == "sold_on_restocka":
        return base + DISPLACEMENT[scenario] * PRODUCTION[cat][1]
    if route == "fed_to_animals":
        return base  # displaced feed production not credited (conservative)
    if route == "composted":
        return base - COMPOST_NET_PER_SHORT_TON / SHORT_TON_KG * 1000
    raise ValueError(route)


def prevention_factor(cat: str) -> float:
    """Food never made: its whole production footprint plus the disposal it would have caused."""
    return PRODUCTION[cat][1] + landfill(cat)


def main():
    products = pd.read_csv(ROOT / "data/raw/products.csv")
    out = pd.read_csv(ROOT / "data/raw/pilot_outcomes.csv", parse_dates=["logged_at"])
    metrics = json.loads((ROOT / "models/metrics.json").read_text())
    out = out.merge(products[["product_id", "category", "list_price_ngn_dec2025"]], on="product_id")

    # Steady state only: skip the first 4 weeks after go-live while sellers adopt the app.
    steady_from = pd.Timestamp("2026-08-31")
    s = out[out.logged_at >= steady_from]
    days = (s.logged_at.dt.normalize().max() - steady_from).days + 1
    year = 365 / days

    route_kg = s.groupby("outcome").kg.sum()
    routes = {}
    for route in ["sold_on_restocka", "fed_to_animals", "composted", "binned"]:
        rs = s[s.outcome == route]
        routes[route] = {
            "kg_per_year": round(rs.kg.sum() * year),
            "confirmed_share": round(float(rs.confirmed_by_receiver.mean()), 3) if len(rs) else 0,
            "seller_revenue_ngn_per_year": round(rs.value_ngn.sum() * year),
            "co2e_t_per_year": {sc: round(sum(r.kg * factor(r.category, route, sc) for r in rs.itertuples()) * year / 1000, 1) for sc in DISPLACEMENT},
        }
    diverted_kg = sum(v["kg_per_year"] for k, v in routes.items() if k != "binned")
    total_kg = sum(v["kg_per_year"] for v in routes.values())
    people = s[s.outcome == "sold_on_restocka"]
    # Buyers pay ~55% of the normal price, so they save the other ~45%.
    buyer_savings = people.value_ngn.sum() / SURPLUS_PRICE_SHARE * (1 - SURPLUS_PRICE_SHARE) * year
    farm_kg = s[s.outcome == "fed_to_animals"]

    # Prevention: what the forecast-driven plan adds (model, cut = 1.0 x forecast, test weeks).
    at_1 = next(r for r in metrics["advice_curve_gbm"] if abs(r["share"] - 1.0) < 1e-9)
    test_kg_day = at_1["kg avoided per day"]
    leftover_mix = s.groupby("category").kg.sum() / s.kg.sum()
    prev_factor = sum(leftover_mix[c] * prevention_factor(c) for c in leftover_mix.index)
    # Each prevented kg would otherwise have been a leftover that earned the average diversion credit.
    avg_div_credit = {sc: sum(r.kg * factor(r.category, r.outcome, sc) for r in s.itertuples()) / s.kg.sum() for sc in DISPLACEMENT}
    prevention = {
        "kg_per_year": round(test_kg_day * 365),
        "factor_kgco2e_per_kg": round(prev_factor, 2),
        "net_co2e_t_per_year": {sc: round(test_kg_day * 365 * (prev_factor - avg_div_credit[sc]) / 1000, 1) for sc in DISPLACEMENT},
        "net_ngn_per_year_6_sellers": round(at_1["net ₦ per day (6 sellers)"] * 365),
        "sales_lost_share": at_1["sales lost (share of units sold)"],
        "leftover_avoided_share": at_1["leftover avoided"],
    }

    res = {
        "scope": "6 simulated Lagos sellers, 15 products; steady state 31 Aug - 29 Nov 2026 annualised",
        "days_observed": days,
        "routes": routes,
        "leftovers_total_kg_per_year": round(total_kg),
        "diverted_kg_per_year": round(diverted_kg),
        "diverted_share": round(diverted_kg / total_kg, 3),
        "to_people_kg_per_year": routes["sold_on_restocka"]["kg_per_year"],
        "meals_per_year": round(routes["sold_on_restocka"]["kg_per_year"] / MEAL_KG),
        "seller_recovered_ngn_per_year": round(s.value_ngn.sum() * year),
        "buyer_savings_ngn_per_year": round(buyer_savings),
        "farm_feed_kg_per_year": round(farm_kg.kg.sum() * year),
        "co2e_t_per_year_diversion": {sc: round(sum(v["co2e_t_per_year"][sc] for v in routes.values()), 1) for sc in DISPLACEMENT},
        "prevention_with_model": prevention,
        "before_after_simulated": metrics["before_vs_after_golive"],
        "factors": {
            c: {
                "production_source": PRODUCTION[c][0],
                "production_kgco2e_per_kg": PRODUCTION[c][1],
                "landfill_source": LANDFILL_PER_SHORT_TON[c][0],
                "landfill_kgco2e_per_kg": round(landfill(c), 3),
                "people_central": round(factor(c, "sold_on_restocka", "central"), 3),
                "feed": round(factor(c, "fed_to_animals", "central"), 3),
                "compost": round(factor(c, "composted", "central"), 3),
                "prevention": round(prevention_factor(c), 3),
            }
            for c in PRODUCTION
        },
    }
    # Per seller, central case: what one average seller of this mix would achieve.
    res["per_seller_per_year"] = {
        "diverted_kg": round(diverted_kg / 6),
        "recovered_ngn": round(res["seller_recovered_ngn_per_year"] / 6),
        "co2e_t_central": round(res["co2e_t_per_year_diversion"]["central"] / 6, 2),
        "meals": round(res["meals_per_year"] / 6),
    }
    (HERE / "impact_results.json").write_text(json.dumps(res, indent=2))
    print(json.dumps({k: res[k] for k in ("diverted_kg_per_year", "diverted_share", "meals_per_year", "seller_recovered_ngn_per_year", "buyer_savings_ngn_per_year", "co2e_t_per_year_diversion", "prevention_with_model", "per_seller_per_year")}, indent=1))


if __name__ == "__main__":
    main()

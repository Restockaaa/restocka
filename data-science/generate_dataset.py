"""
ReStocka simulated pilot dataset (Lagos, 1 Dec 2025 - 29 Nov 2026).

WHY SIMULATED: ReStocka has not run a live pilot yet, so there is no real seller data. This script
generates a realistic stand-in with the same sellers and products as the prototype, so that the
cleaning, analysis and model code is ready for real data. Every behavioural assumption is listed in
ASSUMPTIONS below and in DATA_DICTIONARY.md. Replace data/raw/ with field data and rerun the notebook.

What it writes (data/raw/):
  seller_daily_logs.csv  messy end-of-day logs as sellers would send them (WhatsApp / web form)
  products.csv           product catalogue (category, unit, kg per unit, prices at start)
  suppliers.csv          the six pilot sellers
  calendar_ng.csv        weekdays, Nigerian public holidays, payday window
  weather_lagos_daily.csv simulated daily rainfall
  pilot_outcomes.csv     what happened to leftovers after ReStocka went live (event ledger)

Run:  python generate_dataset.py      (deterministic: seed 42)
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pandas as pd

SEED = 42
START, END = "2025-12-01", "2026-11-29"
PILOT_LIVE = pd.Timestamp("2026-08-03")  # a Monday
OUT = Path(__file__).parent / "data" / "raw"

ASSUMPTIONS = """
- Demand = base x weekday profile x payday x holiday/festive x rain x price effect x noise (lognormal).
- Weekday profiles differ by category (markets quiet on Sunday, meals busiest Friday, shops busiest Saturday).
- Payday window (25th to 2nd): +8% demand; mid-month (15th-24th): -4%.
- Festive season (15 Dec - 3 Jan): bakeries and shops +15%. January slump (4-31 Jan): -10%.
- Public holidays: meals -40%, market stalls -30%, bakeries +10%, shops +20%. Islamic holiday dates are approximate.
- Rain: rainy-day probability by month follows Lagos's wet season (peak June). Heavy rain (>20 mm) cuts
  footfall 20% (25% for open markets); light rain 7%.
- Prices: food inflation 1.2% a month. Tomato prices are seasonal (dear Mar-Jun, cheap Oct-Dec);
  tomato demand responds with elasticity -0.5.
- Before the pilot, sellers prepare/buy stock = their own demand estimate x (1 + buffer). Bakeries add
  25% extra on Mondays out of habit. Buffers: bakery 12%, market 15%, meals 18%, shop 12%.
- After go-live (3 Aug 2026), sellers gradually follow ReStocka's evening plan: over 4 weeks, buffers
  shrink by up to 45% and the Monday habit fades. Adoption is never 100%.
- Leftovers after go-live: a share sells on ReStocka at a discount; most of the rest goes to farms
  (animal feed) or compost; the remainder is binned. Food with meat never goes to pig farms. Dairy has
  no farm route. Before go-live the fate of leftovers was not recorded.
- Log quality: ~4% of seller-days missing, ~2% re-sent (duplicate, sometimes corrected), ~0.4% typo
  (extra zero), ~0.3% produced/left swapped, ~0.5% leftover left blank. Free-text names and units vary.
"""

SUPPLIERS = [
    ("sup-tunde-yaba", "Tunde's Bakery", "bakery", "Yaba", "web"),
    ("sup-tunde-surulere", "Tunde's Bakery", "bakery", "Surulere", "web"),
    ("sup-mama-bisi", "Mama Bisi Tomatoes", "market_trader", "Mile 12", "whatsapp"),
    ("sup-alhaji-musa", "Alhaji Musa Peppers", "market_trader", "Mile 12", "whatsapp"),
    ("sup-iya-basira", "Iya Basira Kitchen", "restaurant", "Akoka", "whatsapp"),
    ("sup-freshmart", "FreshWay Mart", "supermarket", "Ikeja", "web"),
]

# product_id, supplier_id, name, category, unit, unit_kg, base demand/day, price NGN, unit cost NGN, contains_meat
PRODUCTS = [
    ("P01", "sup-tunde-yaba", "Agege bread (large loaf)", "bread", "loaf", 0.80, 540, 1200, 650, False),
    ("P02", "sup-tunde-yaba", "Sardine rolls", "pastry", "piece", 0.12, 180, 700, 350, True),
    ("P03", "sup-tunde-yaba", "Meat pie", "pastry", "piece", 0.15, 120, 800, 420, True),
    ("P04", "sup-tunde-surulere", "Agege bread (large loaf)", "bread", "loaf", 0.80, 410, 1200, 650, False),
    ("P05", "sup-tunde-surulere", "Sardine rolls", "pastry", "piece", 0.12, 130, 700, 350, True),
    ("P06", "sup-mama-bisi", "Tomatoes (crate)", "tomato", "crate", 25.0, 34, 45000, 28000, False),
    ("P07", "sup-mama-bisi", "Tomatoes (basket)", "tomato", "basket", 5.0, 22, 9000, 5600, False),
    ("P08", "sup-alhaji-musa", "Tatashe peppers (basket)", "vegetables", "basket", 12.0, 9, 18000, 11000, False),
    ("P09", "sup-alhaji-musa", "Scotch bonnet / ata rodo (basket)", "vegetables", "basket", 6.0, 8, 15000, 9500, False),
    ("P10", "sup-iya-basira", "Jollof rice & plantain (pack)", "prepared_meal", "pack", 0.45, 70, 2500, 1300, False),
    ("P11", "sup-iya-basira", "Fried rice & chicken (pack)", "prepared_meal", "pack", 0.50, 45, 3200, 1800, True),
    ("P12", "sup-iya-basira", "Moi moi (wrap)", "prepared_meal", "wrap", 0.25, 60, 600, 280, False),
    ("P13", "sup-freshmart", "Strawberry yoghurt 500ml", "dairy", "tub", 0.50, 40, 1800, 1150, False),
    ("P14", "sup-freshmart", "Ripe bananas (bunch)", "fruit", "bunch", 1.50, 28, 2000, 1200, False),
    ("P15", "sup-freshmart", "Sliced bread (family loaf)", "bread", "loaf", 0.70, 60, 1600, 1000, False),
]

# How sellers actually type product names (the notebook maps these back to product_id).
ALIASES = {
    "P01": ["Agege bread", "agege bread (large)", "AGEGE BREAD", "bread agege", "Agege loaf", "agege"],
    "P02": ["Sardine rolls", "sardine roll", "SARDINE ROLLS", "sardine"],
    "P03": ["Meat pie", "meatpie", "meat pies", "MEAT PIE"],
    "P04": ["Agege bread", "agege bread (large)", "Agege loaf", "AGEGE"],
    "P05": ["Sardine rolls", "sardine roll", "sardine"],
    "P06": ["tomato crate", "Tomatoes (crate)", "tomatoes crate", "crate tomato", "tomato"],
    "P07": ["tomato basket", "Tomatoes basket", "small basket tomato", "tomatoes (basket)"],
    "P08": ["tatashe", "Tatashe basket", "TATASHE", "tatase"],
    "P09": ["ata rodo", "rodo basket", "Scotch bonnet", "atarodo"],
    "P10": ["jollof", "Jollof rice & plantain", "jollof + dodo", "JOLLOF"],
    "P11": ["fried rice", "Fried rice & chicken", "fried rice chicken"],
    "P12": ["moi moi", "moimoi", "Moi-moi", "MOI MOI"],
    "P13": ["Strawberry yoghurt 500ml", "yoghurt 500ml", "strawberry yogurt"],
    "P14": ["Ripe bananas", "banana bunch", "bananas"],
    "P15": ["Sliced bread", "family loaf", "sliced bread (family)"],
}

GROUP = {"bread": "bakery", "pastry": "bakery", "tomato": "market", "vegetables": "market", "prepared_meal": "meal", "dairy": "shop", "fruit": "shop"}
# Mon..Sun
DOW = {
    "bakery": [1.00, 0.95, 0.95, 1.00, 1.05, 1.15, 0.80],
    "market": [1.05, 1.00, 1.00, 1.00, 1.05, 1.20, 0.60],
    "meal": [1.00, 1.00, 1.00, 1.05, 1.15, 1.05, 0.70],
    "shop": [0.90, 0.90, 0.95, 1.00, 1.10, 1.30, 1.00],
}
NOISE = {"bakery": 0.10, "market": 0.18, "meal": 0.14, "shop": 0.15}
BUFFER = {"bakery": 0.12, "market": 0.15, "meal": 0.18, "shop": 0.12}
HOLIDAY_EFFECT = {"bakery": 1.10, "market": 0.70, "meal": 0.60, "shop": 1.20}
# Share of leftovers sold on ReStocka after go-live, by category.
T1_SHARE = {"bread": 0.55, "pastry": 0.50, "tomato": 0.50, "vegetables": 0.45, "prepared_meal": 0.60, "dairy": 0.55, "fruit": 0.50}
TIER2_NGN_PER_KG = {"bread": 250, "pastry": 200, "tomato": 120, "vegetables": 100, "fruit": 100, "prepared_meal": 80, "dairy": 0}
SURPLUS_PRICE_SHARE = 0.55  # leftovers sell at ~45% off on average

HOLIDAYS = {
    "2025-12-25": "Christmas Day",
    "2025-12-26": "Boxing Day",
    "2026-01-01": "New Year's Day",
    "2026-03-20": "Eid al-Fitr (approx.)",
    "2026-03-23": "Eid al-Fitr holiday (approx.)",
    "2026-04-03": "Good Friday",
    "2026-04-06": "Easter Monday",
    "2026-05-01": "Workers' Day",
    "2026-05-27": "Eid al-Adha (approx.)",
    "2026-05-28": "Eid al-Adha holiday (approx.)",
    "2026-06-12": "Democracy Day",
    "2026-08-26": "Eid-el-Maulud (approx.)",
    "2026-10-01": "Independence Day",
}
# Probability of rain on a given day, Jan..Dec (shape of Lagos's wet season).
RAIN_P = [0.05, 0.10, 0.25, 0.40, 0.55, 0.70, 0.50, 0.35, 0.55, 0.50, 0.25, 0.08]
RAIN_MEAN_MM = [8, 10, 14, 16, 18, 24, 18, 12, 16, 15, 10, 8]
# Tomato price multiplier Jan..Dec (scarce and dear Mar-Jun, glut Oct-Dec).
TOMATO_SEASON = [1.00, 1.10, 1.30, 1.50, 1.45, 1.30, 1.10, 1.00, 0.95, 0.85, 0.80, 0.85]


def calendar(dates: pd.DatetimeIndex) -> pd.DataFrame:
    d = pd.DataFrame({"date": dates})
    d["day_of_week"] = d.date.dt.day_name()
    d["is_public_holiday"] = d.date.dt.strftime("%Y-%m-%d").isin(HOLIDAYS)
    d["holiday_name"] = d.date.dt.strftime("%Y-%m-%d").map(HOLIDAYS).fillna("")
    dom = d.date.dt.day
    d["payday_window"] = (dom >= 25) | (dom <= 2)
    md = d.date.dt.month * 100 + dom
    d["festive_season"] = (md >= 1215) | (md <= 103)
    d["january_slump"] = (d.date.dt.month == 1) & (dom >= 4)
    return d


def weather(dates: pd.DatetimeIndex, rng: np.random.Generator) -> pd.DataFrame:
    m = dates.month.values - 1
    rainy = rng.random(len(dates)) < np.take(RAIN_P, m)
    mm = np.where(rainy, rng.gamma(1.6, np.take(RAIN_MEAN_MM, m) / 1.6), 0.0)
    tmax = 31.5 - 2.5 * np.isin(m, [5, 6, 7]) + rng.normal(0, 0.8, len(dates)) - 0.04 * mm
    return pd.DataFrame({"date": dates, "rain_mm": mm.round(1), "tmax_c": tmax.round(1)})


def simulate(rng: np.random.Generator):
    dates = pd.date_range(START, END, freq="D")
    cal = calendar(dates)
    wx = weather(dates, rng)
    months_in = (dates.year - 2025) * 12 + dates.month - 12 + (dates.day - 1) / 30
    inflation = 1.012 ** months_in.values

    days, outcomes = [], []
    eid = 1
    for pid, sid, name, cat, unit, ukg, base, price0, cost0, meat in PRODUCTS:
        g = GROUP[cat]
        dowf = np.take(DOW[g], dates.day_of_week.values)
        payday = np.where(cal.payday_window, 1.08, np.where(dates.day.isin(range(15, 25)), 0.96, 1.0))
        hol = np.where(cal.is_public_holiday, HOLIDAY_EFFECT[g], 1.0)
        fest = np.where(cal.festive_season & (g in ("bakery", "shop")), 1.15, 1.0) * np.where(cal.january_slump, 0.90, 1.0)
        heavy, light = wx.rain_mm.values > 20, (wx.rain_mm.values > 0) & (wx.rain_mm.values <= 20)
        rain = np.where(heavy, 0.75 if g == "market" else 0.80, np.where(light, 0.93, 1.0))
        season = np.take(TOMATO_SEASON, dates.month.values - 1) if cat == "tomato" else np.ones(len(dates))
        price = price0 * inflation * season
        cost = cost0 * inflation * season
        elastic = season ** -0.5
        noise = rng.lognormal(-NOISE[g] ** 2 / 2, NOISE[g], len(dates))
        demand = base * dowf * payday * hol * fest * rain * elastic * noise

        # What the seller expects: a 4-week average by weekday. They don't foresee rain, paydays or holidays.
        expected_level = pd.Series(demand / dowf).rolling(28, min_periods=1).mean().shift(1).fillna(base).values
        expected = expected_level * dowf
        weeks_live = np.clip((dates - PILOT_LIVE).days / 28, 0, 1)  # 0 before go-live, ramps to 1 over 4 weeks
        adoption = weeks_live * rng.uniform(0.75, 0.95)
        buffer = BUFFER[g] * (1 - 0.45 * adoption)
        monday = np.where((dates.day_of_week == 0) & (g == "bakery"), 1 + 0.25 * (1 - adoption), 1.0)
        prep_noise = rng.normal(1, 0.03, len(dates))
        produced = np.maximum(1, np.round(expected * (1 + buffer) * monday * prep_noise)).astype(int)
        demand_units = np.round(demand).astype(int)
        sold = np.minimum(produced, demand_units)
        surplus = produced - sold

        for i, day in enumerate(dates):
            days.append((day, sid, pid, int(produced[i]), int(sold[i]), int(surplus[i]), round(float(price[i]), -1), round(float(cost[i]), -1)))
            if day < PILOT_LIVE or surplus[i] == 0:
                continue
            left = int(surplus[i])
            t1 = min(left, int(round(left * T1_SHARE[cat] * rng.uniform(0.75, 1.15))))
            rest = left - t1
            has_route = TIER2_NGN_PER_KG[cat] > 0
            t2 = int(round(rest * rng.uniform(0.55, 0.85))) if has_route else 0
            binned = rest - t2
            at = day + pd.Timedelta(hours=19)

            def ev(outcome, q, value, confirmed, hrs):
                nonlocal eid
                outcomes.append((f"E{eid:06d}", (at + pd.Timedelta(hours=hrs)).strftime("%Y-%m-%d %H:%M"), sid, pid, outcome, q, round(q * ukg, 2), int(value), confirmed))
                eid += 1

            if t1:
                ev("sold_on_restocka", t1, t1 * price[i] * SURPLUS_PRICE_SHARE, rng.random() < 0.92, 1)
            if t2:
                to_feed = not meat and rng.random() < 0.7
                kind = "fed_to_animals" if to_feed else "composted"
                value = t2 * ukg * TIER2_NGN_PER_KG[cat] if to_feed else 0
                ev(kind, t2, value, rng.random() < (0.85 if to_feed else 0.5), 3)
            if binned:
                ev("binned", binned, 0, False, 4)

    truth = pd.DataFrame(days, columns=["date", "supplier_id", "product_id", "produced", "sold", "surplus", "price_ngn", "unit_cost_ngn"])
    outc = pd.DataFrame(outcomes, columns=["event_id", "logged_at", "supplier_id", "product_id", "outcome", "qty", "kg", "value_ngn", "confirmed_by_receiver"])
    return cal, wx, truth, outc


def fmt_price(p: float, rng: np.random.Generator) -> str:
    r = rng.random()
    if r < 0.45:
        return f"{int(p)}"
    if r < 0.70:
        return f"₦{int(p):,}"
    if r < 0.85:
        return f"N{int(p)}"
    return f"{p / 1000:.1f}k".replace(".0k", "k")


def fmt_qty(q: int, unit: str, rng: np.random.Generator) -> str:
    r = rng.random()
    if r < 0.55:
        return str(q)
    if r < 0.85:
        return f"{q} {unit}{'s' if q != 1 else ''}"
    return f"{q}{unit}"


def messy_logs(truth: pd.DataFrame, rng: np.random.Generator) -> pd.DataFrame:
    prod = {p[0]: p for p in PRODUCTS}
    chan = {s[0]: s[4] for s in SUPPLIERS}
    rows = []
    for r in truth.itertuples(index=False):
        if rng.random() < 0.04:  # seller didn't log that day
            continue
        unit = prod[r.product_id][4]
        alias = rng.choice(ALIASES[r.product_id])
        name = alias.lower() if rng.random() < 0.2 else alias
        produced, left = r.produced, r.surplus
        if rng.random() < 0.004:
            produced = produced * 10  # typo: extra zero
        if rng.random() < 0.003:
            produced, left = left, produced  # fields swapped
        left_txt = "" if rng.random() < 0.005 else fmt_qty(int(left), unit, rng)
        sent = r.date + pd.Timedelta(minutes=int(rng.integers(18 * 60, 22 * 60)))
        note = ""
        nr = rng.random()
        if nr < 0.03:
            note = "rain heavy today"
        elif nr < 0.05:
            note = "no light, generator"
        elif nr < 0.06:
            note = "customers low"
        rows.append([sent, r.supplier_id, chan[r.supplier_id], name, fmt_qty(int(produced), unit, rng), left_txt, fmt_price(r.price_ngn, rng), note])
        if rng.random() < 0.02:  # re-sent, sometimes corrected
            again = list(rows[-1])
            again[0] = sent + pd.Timedelta(minutes=int(rng.integers(2, 90)))
            if rng.random() < 0.4 and left > 0:
                again[5] = fmt_qty(int(max(0, left + rng.integers(-2, 3))), unit, rng)
            rows.append(again)
    df = pd.DataFrame(rows, columns=["received_at", "supplier_id", "channel", "product_text", "produced_text", "left_text", "price_text", "note"])
    df = df.sort_values("received_at").reset_index(drop=True)
    df.insert(0, "log_id", [f"L{i + 1:06d}" for i in range(len(df))])
    df["received_at"] = df.received_at.dt.strftime("%Y-%m-%d %H:%M")
    return df


def main():
    rng = np.random.default_rng(SEED)
    OUT.mkdir(parents=True, exist_ok=True)
    cal, wx, truth, outc = simulate(rng)
    logs = messy_logs(truth, rng)

    pd.DataFrame(SUPPLIERS, columns=["supplier_id", "business_name", "business_type", "area", "channel"]).to_csv(OUT / "suppliers.csv", index=False)
    pd.DataFrame(
        [(p[0], p[1], p[2], p[3], p[4], p[5], p[7], p[8], p[9], TIER2_NGN_PER_KG[p[3]]) for p in PRODUCTS],
        columns=["product_id", "supplier_id", "product_name", "category", "unit", "unit_kg", "list_price_ngn_dec2025", "unit_cost_ngn_dec2025", "contains_meat", "farm_price_ngn_per_kg"],
    ).to_csv(OUT / "products.csv", index=False)
    cal.assign(date=cal.date.dt.strftime("%Y-%m-%d")).to_csv(OUT / "calendar_ng.csv", index=False)
    wx.assign(date=wx.date.dt.strftime("%Y-%m-%d")).to_csv(OUT / "weather_lagos_daily.csv", index=False)
    logs.to_csv(OUT / "seller_daily_logs.csv", index=False)
    outc.to_csv(OUT / "pilot_outcomes.csv", index=False)
    (OUT / "ASSUMPTIONS.txt").write_text(ASSUMPTIONS.strip() + "\n")
    print(f"{len(logs):,} log rows, {len(outc):,} outcome events, {truth.surplus.sum():,} surplus units over {truth.date.nunique()} days")


if __name__ == "__main__":
    main()

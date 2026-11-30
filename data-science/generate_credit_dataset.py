"""Simulated loan book for ReStocka's credit-readiness model.

ReStocka has no lender partner yet, so there are no real repayment outcomes. This script
simulates 4,000 Lagos food micro-businesses that took a 13-week working-capital loan,
with the records ReStocka would hold on each of them and whether they repaid on time.

Every assumption is in ASSUMPTIONS below and is written to data/raw/CREDIT_ASSUMPTIONS.txt.
Replace data/raw/credit_applicants.csv with a partner lender's outcomes and rerun the notebook.

Run:  python generate_credit_dataset.py
"""

from pathlib import Path

import numpy as np
import pandas as pd

SEED = 7
N = 4000
OUT = Path(__file__).parent / "data" / "raw"

ASSUMPTIONS = """
SIMULATED CREDIT DATASET: ASSUMPTIONS (seed 7, 4,000 businesses)

Who: Lagos food micro-businesses using ReStocka: bakeries 30%, market traders 35%,
restaurants 25%, supermarkets 10%.

The loan: a 13-week working-capital loan of about 2 weeks of average sales.
Outcome `repaid_on_time` = 1 if every instalment was paid within 7 days of its due date.
Target share of late payers: about 18% (assumed; Nigerian microfinance portfolio-at-risk
figures vary widely by lender and year, so this is a modelling choice, not a statistic).

ReStocka record features (what the app can compute from a seller's own logs):
- weeks_of_records       4 to 52 weeks of daily logs
- avg_weekly_sales_ngn   lognormal; median by type: bakery 2.5m, trader 1.5m,
                         restaurant 1.2m, supermarket 6m; sigma 0.6
- sales_cv               week-to-week variation of sales (coefficient of variation)
- waste_rate             share of stock left over at closing; mean by type:
                         bakery 10%, trader 15%, restaurant 12%, supermarket 6%
- waste_trend_pts        change in waste rate over the last 8 weeks, in points
- diverted_share         share of leftovers sold, donated, fed or composted (not binned)
- logging_share          share of the last 28 days with a log
- buyer_rating           average buyer rating, 1 to 5

Traditional lender features (what a lender can see today without ReStocka):
- years_trading, has_bank_account (BVN-linked), self_reported_monthly_sales_ngn
  (true sales x a noisy factor, sd 40%, because informal sales are rarely recorded)

How the outcome is generated (log-odds of repaying on time, standardised features):
  + record length, logging consistency, buyer rating, years trading, bank account
  - sales volatility (strongest), waste rate, a rising waste trend
  + share of leftovers diverted from the bin
  - an extra penalty when sales are volatile AND records are short
  plus logistic noise. Wasted stock is lost working capital, which is why waste enters
  the repayment model: that link is an assumption to test in the pilot, not a finding.

Because the outcome is generated from these features, model scores here show that the
pipeline works. They are not evidence that the features predict real repayment.
"""

TYPES = {
    #               share  median sales  waste mean
    "bakery":       (0.30, 2_500_000, 0.10),
    "market_trader": (0.35, 1_500_000, 0.15),
    "restaurant":   (0.25, 1_200_000, 0.12),
    "supermarket":  (0.10, 6_000_000, 0.06),
}


def beta_mean(rng, mean, k, size):
    return rng.beta(mean * k, (1 - mean) * k, size)


def main():
    rng = np.random.default_rng(SEED)
    types = rng.choice(list(TYPES), size=N, p=[v[0] for v in TYPES.values()])
    med = np.array([TYPES[t][1] for t in types])
    wmean = np.array([TYPES[t][2] for t in types])

    df = pd.DataFrame({
        "business_id": [f"B{i:04d}" for i in range(N)],
        "business_type": types,
        "weeks_of_records": rng.integers(4, 53, N),
        "avg_weekly_sales_ngn": np.round(med * np.exp(rng.normal(0, 0.6, N)), -3),
        "sales_cv": np.clip(rng.gamma(4, 0.06, N), 0.03, 0.9),
        "waste_rate": np.clip(beta_mean(rng, wmean, 30, N), 0.005, 0.6),
        "waste_trend_pts": np.round(rng.normal(-1.0, 3.0, N), 2),
        "diverted_share": beta_mean(rng, 0.6, 6, N),
        "logging_share": beta_mean(rng, 0.75, 6, N),
        "buyer_rating": np.round(np.clip(rng.normal(4.4, 0.35, N), 2.5, 5.0), 1),
        "years_trading": np.round(np.clip(rng.gamma(2.2, 2.6, N), 0.5, 30), 1),
        "has_bank_account": (rng.random(N) < 0.8).astype(int),
    })
    df["self_reported_monthly_sales_ngn"] = np.round(
        df.avg_weekly_sales_ngn * 4.3 * np.clip(rng.normal(1, 0.4, N), 0.3, 2.2), -3)

    z = lambda s: (s - s.mean()) / s.std()
    logit = (
        2.05
        + 0.55 * z(np.log(df.weeks_of_records))
        + 0.60 * z(df.logging_share)
        + 0.35 * z(df.buyer_rating)
        - 0.95 * z(df.sales_cv)
        - 0.55 * z(df.waste_rate / wmean)          # waste relative to what's normal for the trade
        - 0.30 * z(df.waste_trend_pts)
        + 0.30 * z(df.diverted_share)
        + 0.15 * z(np.log(df.avg_weekly_sales_ngn))
        + 0.35 * z(np.log(df.years_trading))
        + 0.40 * (df.has_bank_account - 0.8)
        - 0.60 * ((df.sales_cv > 0.35) & (df.weeks_of_records < 12))
        + pd.Series(types).map({"bakery": 0.1, "market_trader": -0.1, "restaurant": -0.15, "supermarket": 0.3}).values
    )
    p = 1 / (1 + np.exp(-logit))
    df["repaid_on_time"] = (rng.random(N) < p).astype(int)

    for c in ("sales_cv", "waste_rate", "diverted_share", "logging_share"):
        df[c] = df[c].round(4)

    OUT.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUT / "credit_applicants.csv", index=False)
    (OUT / "CREDIT_ASSUMPTIONS.txt").write_text(ASSUMPTIONS.strip() + "\n")
    print(f"{len(df)} businesses, {1 - df.repaid_on_time.mean():.1%} paid late")


if __name__ == "__main__":
    main()

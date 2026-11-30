# Model card: ReStocka credit-readiness scorecard

| | |
|---|---|
| What it predicts | The chance a Lagos food micro-business repays a 13-week working-capital loan on time (every instalment within 7 days of its due date) |
| Used for | The seller's Finance page (`/finance`): band A–D, an indicative loan amount, what helps and what to improve, and the lender statement |
| Not used for | Making or refusing a loan. ReStocka shows readiness; the lender decides and sets the terms |
| Model | Logistic regression on standardised features (`credit_scorecard.json`, copied to `src/lib/credit-model.json`) |
| Training data | **Simulated** loan book: 4,000 businesses, 3,000 for training and 1,000 held out ([`generate_credit_dataset.py`](../generate_credit_dataset.py), seed 7) |
| Notebook | [`notebooks/restocka_credit_readiness.ipynb`](../notebooks/restocka_credit_readiness.ipynb) |

## Features (all from the seller's own ReStocka records)

| Feature | Definition | Effect on repayment |
|---|---|---|
| `sales_cv` | Week-to-week variation of sales (standard deviation ÷ mean) | Strongest: more volatile, less likely to repay |
| `logging_share` | Share of the last 28 days with a log | More consistent logging, more likely |
| `waste_rel` | Waste rate ÷ the average for the business type | More waste than normal, less likely |
| `log_weeks` | Log of weeks of records | Longer history, more likely |
| `buyer_rating` | Average buyer rating | Higher, more likely |
| `diverted_share` | Share of leftovers sold, donated, fed or composted | Higher, more likely |
| `waste_trend_pts` | Change in waste rate vs the month before | Rising waste, less likely |
| `log_sales` | Log of average weekly sales | Small positive effect |
| business type | Market trader, restaurant, supermarket (bakery is the base) | Small |

## Results on the 1,000 held-out businesses

| Model | Test AUC | KS | Brier |
|---|---|---|---|
| Traditional data only (years trading, bank account, self-reported sales, type) | 0.61 | 0.17 | 0.150 |
| **ReStocka records (this scorecard)** | **0.81** | **0.49** | **0.114** |
| Combined, logistic | 0.83 | 0.50 | 0.111 |
| Combined, gradient boosting | 0.80 | 0.46 | 0.124 |

**Inclusion.** Approving from the best score down until 10% of those approved pay late: traditional data approves 24% of applicants, ReStocka records 78%, combined 82%.

**Bands** (test set): A ≤ 5% predicted late (actual 4.0%), B 5–10% (8.9%), C 10–20% (13.0%), D > 20% (41.8%).

**Fairness.** At the 10% cut-off the scorecard approves more businesses than traditional data in every business type and size fifth. Approved restaurants paid late 13.4% of the time, above the 10% limit, and approved supermarkets 1.1%, so a lender may set a cut-off per business type.

## Green rating (a rule, not a model)

`0.6 × (1 − min(waste_rel, 2) ÷ 2) + 0.4 × diverted_share` → A ≥ 0.70, B ≥ 0.55, C ≥ 0.40, else D. A and B are flagged as eligible for green-loan pricing. In the simulated book, late-payment rates were 10% (A), 16% (B), 19% (C) and 31% (D).

## Limits

- **The outcomes are simulated** from the same features, so the scores are expected to be good. They show the pipeline works end to end, not that these records predict real repayment.
- **Self-reported inputs.** Daily sales and leftovers are logged by the seller; only buyer pickups and farm collections are confirmed by a second party. The statement marks the difference.
- **Cold start.** The app shows no score until 14 of the last 28 days are logged.
- **Feature range.** Inputs are clipped to the 1st–99th percentile of the training data.

## Before real use

1. Partner with one microfinance bank or fintech lender; sellers opt in to share their statement and the lender shares repayment status back.
2. After about 300 loans, refit, recalibrate the bands and repeat the inclusion and fairness checks, including by the owner's gender and age where the lender holds that data.
3. Follow the Nigeria Data Protection Act 2023 for consent, purpose limits and retention.

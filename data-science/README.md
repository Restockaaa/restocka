# ReStocka data science

The data, notebook and model behind ReStocka's evening plan, which tells each seller how much food they'll have left tomorrow and how much less to make.

> **The data is simulated.** ReStocka hasn't run a live pilot yet, so this folder uses a realistic stand-in for the six Lagos sellers in the prototype. Every assumption is written down. The code is built for real logs: swap in field data and rerun.

| What | Where |
|---|---|
| Dataset generator (all assumptions in one place) | [`generate_dataset.py`](generate_dataset.py), [`data/raw/ASSUMPTIONS.txt`](data/raw/ASSUMPTIONS.txt) |
| Raw data (messy seller logs, catalogue, calendar, weather, leftover outcomes) | [`data/raw/`](data/raw/) |
| Clean data (one row per product per day) | [`data/processed/daily_panel.csv`](data/processed/daily_panel.csv) |
| Column definitions and cleaning rules | [`DATA_DICTIONARY.md`](DATA_DICTIONARY.md) |
| Notebook: cleaning, EDA, model, backtest | [`notebooks/restocka_surplus_forecast.ipynb`](notebooks/restocka_surplus_forecast.ipynb) |
| Trained model, scores, model card | [`models/`](models/) |
| Charts used in the presentation | [`figures/`](figures/) |
| Impact model (kg, meals, ₦, CO₂e with cited factors) | [`impact/impact_model.py`](impact/impact_model.py) → [`impact/impact_results.json`](impact/impact_results.json), written up in [`../docs/impact-assessment.md`](../docs/impact-assessment.md) |

## Headline results (8 held-out test weeks)

- **The forecast is 22% more accurate than the app's current method.** Error (WAPE) falls from 84% to 65%, and the model improves on every seller type.
- **The advice it drives loses fewer sales and earns more.** At the app's current 70% cut, the model's advice loses 1.1% of sales against 2.9%, and nets about ₦17.8k a day against ₦4.5k across six sellers.
- **Cutting by the full forecast avoids 51% of leftovers** (about 97 kg a day) for the same net money.
- **Bakeries leave about 31% of Monday's bake over,** against 11–15% on other days. **Heavy rain roughly doubles leftovers;** paydays reduce them.

All of these results come from simulated data. See the model card for the limits.

## Credit readiness (Finance track)

The same records also tell a lender whether a seller is ready for a working-capital loan.

| What | Where |
|---|---|
| Simulated loan book (4,000 food businesses) and its assumptions | [`generate_credit_dataset.py`](generate_credit_dataset.py) → [`data/raw/credit_applicants.csv`](data/raw/credit_applicants.csv), [`data/raw/CREDIT_ASSUMPTIONS.txt`](data/raw/CREDIT_ASSUMPTIONS.txt) |
| Notebook: checks, EDA, three models, inclusion, fairness, green rating | [`notebooks/restocka_credit_readiness.ipynb`](notebooks/restocka_credit_readiness.ipynb) |
| Scorecard used by the app, metrics, model card | [`models/credit_scorecard.json`](models/credit_scorecard.json), [`models/credit_metrics.json`](models/credit_metrics.json), [`models/CREDIT_MODEL_CARD.md`](models/CREDIT_MODEL_CARD.md) |

- **ReStocka records rank repayment far better than what a lender sees today:** test AUC 0.81 against 0.61.
- **More sellers qualify at the same risk:** at a 10% late-payment limit, 78% of applicants are approved against 24%, and more in every business type and size band.
- **Greener sellers repaid more reliably:** 10% paid late in green grade A against 31% in grade D.

The loan outcomes are simulated from the features, so these numbers show the method, not real-world evidence.

## Run it

```bash
cd data-science
python -m venv .venv && source .venv/bin/activate   # or: uv venv .venv
pip install -r requirements.txt
python generate_dataset.py                          # rewrites data/raw/ (deterministic)
jupyter nbconvert --to notebook --execute --inplace notebooks/restocka_surplus_forecast.ipynb
python impact/impact_model.py                      # impact numbers (reads the notebook's metrics)
python generate_credit_dataset.py                  # simulated loan book
jupyter nbconvert --to notebook --execute --inplace notebooks/restocka_credit_readiness.ipynb
cp models/credit_scorecard.json ../src/lib/credit-model.json   # ship the scorecard to the app
```

It runs in under a minute on a laptop.

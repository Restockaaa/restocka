# Model card: ReStocka leftover forecast (`surplus_gbm.joblib`)

## What it does

It predicts how many units of each product a seller will have left at closing tomorrow, so the evening plan can tell them how much less to make or buy ("make 531 Agege bread, not 605").

## Model

- **Algorithm:** scikit-learn `HistGradientBoostingRegressor` with `loss="absolute_error"`, learning rate 0.03, 400 trees, at most 15 leaves per tree, at least 20 rows per leaf, L2 regularisation 1.0.
- **Target:** leftover units divided by the product's average daily production over the previous 28 days. Predictions are multiplied back to units, which lets one model serve products from 9 baskets to 500 loaves.
- **Features** (all known the evening before):
  - weekday and month;
  - payday window, public holiday, festive season, January slump;
  - rainfall;
  - whether ReStocka is live, and days since go-live;
  - product and category;
  - leftover rate yesterday and a week ago, 7- and 28-day averages, and the same-weekday average over the last 6 weeks.
- **File:** `surplus_gbm.joblib` is a dict with `model`, `features`, `categorical`, `target` and `params`. Load it with `joblib.load` and build features as in the notebook (section 4).

## Data

The training data is **simulated**: 6 Lagos sellers and 15 products, 1 Dec 2025 – 6 Sep 2026 (training) plus 7 Sep – 4 Oct (validation, then refitted). See `../DATA_DICTIONARY.md` and `../data/raw/ASSUMPTIONS.txt`.

## Results on held-out test weeks (5 Oct – 29 Nov 2026, 759 product-days)

| Method | WAPE | MAE, kg per day (all sellers) | MAPE (days with leftovers) |
|---|---|---|---|
| Naive: same weekday last week | 107.2% | 230 | 123.5% |
| Prototype: 6-week weekday mean × trend (what the app uses) | 84.1% | 182 | 89.3% |
| **Gradient boosting** | **65.4%** | **156** | **69.4%** |

It improves on the prototype for every seller type:

| Seller type | Improvement |
|---|---|
| Bakeries | 24% |
| Supermarket | 23% |
| Restaurant | 12% |
| Market stalls | 11% |

**What the advice would have done** (cut = share × forecast, test weeks, six sellers):

| Forecast and cut | Leftover avoided | Sales lost | Net per day |
|---|---|---|---|
| Prototype, 0.7 | 45% | 2.9% | ₦4,490 |
| Model, 0.7 | 37% | 1.1% | ₦17,790 |
| Model, 1.0 | 51% | 1.8% | ₦18,433 |

Net = production cost saved − revenue lost from missed sales − what avoided leftovers would have earned on ReStocka.

## Intended use

It is meant to drive the evening plan for sellers who have at least 8 weeks of logs. Sellers with less history keep the prototype's simple forecast. The model should be retrained weekly.

## Limits and risks

- **Simulated data:** the scores show the method works on data with these assumptions, not that it works in Lagos. Rerun on pilot logs before relying on it.
- **Rain is the actual value, not a forecast.** In production use a next-day forecast; expect a somewhat worse score.
- **Sold-out days hide true demand.** The model learns leftovers, not demand.
- **It under-forecasts slightly on purpose** (median loss; bias about −4 units). That keeps cuts cautious, so sellers rarely run out.
- **Error is high in absolute terms.** Leftovers are what remains after an uncertain day of sales. The advice should be a suggestion the seller can override, never an automatic order.

# ReStocka dataset: data dictionary

> **Simulated data.** ReStocka has not run a live pilot yet. These files come from `generate_dataset.py` (seed 42), modelled on the six Lagos sellers in the prototype, 1 Dec 2025 – 29 Nov 2026, with ReStocka "live" from 3 Aug 2026. Every behavioural assumption is in [`data/raw/ASSUMPTIONS.txt`](data/raw/ASSUMPTIONS.txt). Replace `data/raw/` with real field logs in the same shape and rerun the notebook.

## Raw files (`data/raw/`)

### `seller_daily_logs.csv` — end-of-day logs as sellers send them (5,333 rows)

This is the messy input the notebook cleans. Each row is one message about one product on one evening.

| Column | Type | Meaning |
|---|---|---|
| `log_id` | text | Unique id, e.g. `L000123` |
| `received_at` | datetime (local, Lagos) | When the message arrived, 18:00–22:00 |
| `supplier_id` | text | Seller (see `suppliers.csv`) |
| `channel` | `whatsapp` / `web` | How it was sent |
| `product_text` | free text | Product as the seller typed it: `agege`, `AGEGE BREAD`, `tomato crate`… |
| `produced_text` | free text | Units made or bought that day: `540`, `540 loaves`, `34crate` |
| `left_text` | free text | Units left at closing. Sometimes blank |
| `price_text` | free text | Selling price per unit: `1200`, `₦1,200`, `N1200`, `1.2k` |
| `note` | free text | Optional remark from the seller ("rain heavy today") |

**Known problems, deliberately included:**
- about 4% of seller-days are missing;
- about 2% of messages were re-sent, some with a corrected figure;
- about 0.4% have a typo with an extra zero;
- about 0.3% have produced and left swapped;
- about 0.5% have the leftover left blank.

### `products.csv` — product catalogue (15 rows)

| Column | Meaning |
|---|---|
| `product_id` | `P01`–`P15` |
| `supplier_id` | Seller who sells it |
| `product_name` | Standard name |
| `category` | `bread`, `pastry`, `tomato`, `vegetables`, `prepared_meal`, `dairy`, `fruit` (same keys as the app) |
| `unit` | Selling unit: loaf, piece, crate, basket, pack, wrap, tub, bunch |
| `unit_kg` | Approximate kg per unit, used to convert to weight |
| `list_price_ngn_dec2025` | Normal selling price per unit, Dec 2025 (₦) |
| `unit_cost_ngn_dec2025` | Cost to make or buy one unit, Dec 2025 (₦) |
| `contains_meat` | True if it can't go to pig farms (African swine fever rule) |
| `farm_price_ngn_per_kg` | What farms pay per kg for feed; 0 = no farm route (dairy) |

### `suppliers.csv` — the six sellers

| Column | Meaning |
|---|---|
| `supplier_id` | Seller id |
| `business_name` | Business name |
| `business_type` | `bakery`, `market_trader`, `restaurant`, `supermarket` |
| `area` | Lagos area (Yaba, Surulere, Mile 12, Akoka, Ikeja) |
| `channel` | Main way they send logs |

### `calendar_ng.csv` — one row per day

| Column | Meaning |
|---|---|
| `date` | Date |
| `day_of_week` | Monday…Sunday |
| `is_public_holiday` | Nigerian public holiday. Islamic holiday dates are approximate |
| `holiday_name` | Name of the holiday, if any |
| `payday_window` | 25th of the month to the 2nd of the next |
| `festive_season` | 15 Dec – 3 Jan |
| `january_slump` | 4–31 Jan |

### `weather_lagos_daily.csv` — simulated daily weather

| Column | Meaning |
|---|---|
| `date` | Date |
| `rain_mm` | Rainfall (mm). Wet-season shape peaks in June |
| `tmax_c` | Daily maximum temperature (°C) |

### `pilot_outcomes.csv` — what happened to leftovers after go-live (3,219 events)

Same idea as the app's `batch_events` ledger.

| Column | Meaning |
|---|---|
| `event_id` | Unique id |
| `logged_at` | When it happened |
| `supplier_id`, `product_id` | Seller and product |
| `outcome` | `sold_on_restocka`, `fed_to_animals`, `composted`, `binned` |
| `qty`, `kg` | Amount |
| `value_ngn` | Money the seller recovered (discount sale or farm payment). 0 for compost and bin |
| `confirmed_by_receiver` | True if the buyer or farm confirmed with a pickup code; false if only the seller reported it |

## Processed files (`data/processed/`)

### `daily_panel.csv` — clean table, one row per product per day (5,460 rows)

Every product on every day, including days with no log (`logged = False`, numbers blank). It combines the cleaned logs, catalogue, calendar and weather.

| Column | Meaning |
|---|---|
| `product_id`, `date`, `supplier_id`, `product_name`, `category`, `unit`, `unit_kg`, `contains_meat`, `farm_price_ngn_per_kg` | From the catalogue |
| `produced` | Units made or bought (cleaned) |
| `surplus` | Units left at closing (cleaned). **The forecasting target** |
| `sold` | `produced − surplus` |
| `surplus_rate` | `surplus / produced` |
| `surplus_kg` | `surplus × unit_kg` |
| `price_ngn` | Selling price that day (cleaned) |
| `unit_cost_ngn` | Estimated cost per unit that day (price × the catalogue's cost/price ratio) |
| `surplus_cost_ngn` | `surplus × unit_cost_ngn`: money tied up in leftovers |
| `day_of_week`, `is_public_holiday`, `holiday_name`, `payday_window`, `festive_season`, `january_slump` | From the calendar |
| `rain_mm`, `tmax_c` | From the weather file |
| `logged` | False if the seller sent nothing that day |
| `pilot_live` | True from 3 Aug 2026 |
| `group` | Bakery, Market stall, Restaurant, Supermarket |

### `test_predictions.csv` — forecasts for the 8 test weeks (5 Oct – 29 Nov 2026)

Columns: `date`, `product_id`, `product_name`, `surplus` (actual), and leftover forecasts from three methods:
- `pred_naive`: same weekday last week;
- `pred_prototype`: the app's current method;
- `pred_gbm`: the gradient-boosting model.

## Cleaning rules (applied in the notebook)

| Problem | Rows affected | Rule |
|---|---|---|
| Free-text product names | 0 unmapped | Keyword rules per seller |
| Re-sent messages | 111 removed | Keep the latest per seller, product and day |
| Produced and left swapped | 13 | Swap back when left > produced |
| Extra zero typed | 19 fixed | Produced > 4× the 4-week median → divide by 10 if that fits |
| Leftover blank | 29 | Kept, but not used as a model target |
| No log that day | 4.4% of seller-days | Left blank, not invented |

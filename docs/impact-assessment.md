# ReStocka impact assessment

**Estimated waste reduction, resource savings and environmental benefit for a six-seller Lagos pilot**

> **Read first.** ReStocka hasn't run a live pilot yet. Every pilot number below comes from a **simulated** year of seller data (see [`data-science/`](../data-science/README.md)), turned into impact with **published emission factors**. These are estimates that show the size of the opportunity and exactly how the pilot will measure it. They are not observed results. All figures are reproducible: `python data-science/impact/impact_model.py` writes them to [`impact_results.json`](../data-science/impact/impact_results.json).

## 1. Summary

For six sellers (two bakery branches, two market stalls, a restaurant and a supermarket), once ReStocka is in steady use:

| Impact | Per year, six sellers | Per seller |
|---|---|---|
| Leftover food kept from the dumpsite | **71 tonnes** (85% of all leftovers) | 11.8 t |
| …of which eaten by people | 40.5 t, about **96,000 meals** | 16,000 meals |
| …of which fed to farm animals | 19.8 t | 3.3 t |
| …of which composted | 10.8 t | 1.8 t |
| Money sellers recover from leftovers | **₦49.5 million** | ₦8.25 million |
| Money buyers save (≈45% off normal prices) | ₦37.9 million | ₦6.3 million |
| CO₂e avoided by diverting leftovers | **81 t** (range 43–119 t) | 13.5 t |
| Extra from the forecast (food never made) | 35 t less food made, a further **51 t CO₂e** (35–67 t), ₦6.7 million net | — |

So the two levers together avoid about **130 tonnes of CO₂e a year** in the central case, for six sellers.

The two levers are:
1. **Recovery:** selling, feeding or composting what's left.
2. **Prevention:** making less in the first place.

## 2. The problem

- **The scale is global.** FAO estimates that about 1.3 billion tonnes of edible food is lost or wasted each year, with a carbon footprint of about 3.3 billion tonnes of CO₂e [1].
- **Most of it is consumer-level waste.** UNEP's Food Waste Index Report 2024 estimates that 1.05 billion tonnes of food was wasted in households, food service and retail in 2022, about 19% of the food available to consumers [2].
- **Lagos food sellers waste daily.** Bakeries, market traders and food vendors throw food away every day: unsold bread, soft tomatoes, cooked meals past their safe time. They have no quick way to sell it cheaply, nobody to give it to before it spoils, and no way to know they'll over-prepare tomorrow.
- **Where waste ends up makes it worse.** Food left in open dumpsites rots without oxygen and gives off methane, a potent greenhouse gas.

## 3. How ReStocka creates impact

ReStocka acts at three points:

| Lever | What happens | What we count |
|---|---|---|
| **Prevent** | The evening plan forecasts tomorrow's leftovers and tells the seller how much less to make | Food not produced: its whole production footprint plus the disposal it would have caused |
| **Recover for people** | Leftovers are listed at a discount; buyers reserve, pay and collect with a code | Food eaten instead of dumped |
| **Recover for animals or compost** | What people don't buy goes automatically to farms with standing orders (pig, poultry, fish) or to compost (black soldier fly) | Food fed or composted instead of dumped |

Food safety rules are built into routing:
- meat never goes to pig farms (African swine fever);
- cooked meals have a time limit;
- dairy has no farm route.

## 4. Method

### 4.1 What is measured

Every outcome is an event in the app's ledger (`batch_events`):
- `collected` and `donated`: eaten by people;
- `fed_to_animals`;
- `composted`;
- `binned`.

Each event records kg, ₦ and **who confirmed it**:
- *Confirmed:* the receiver entered the pickup code.
- *Reported:* the seller logged it, but no receiver confirmed.

This split appears in the app's Insights page and in the ESG export.

### 4.2 Counterfactual

Without ReStocka, leftovers would have been dumped. This is the main assumption: if some food was already given away informally, the credit attributable to ReStocka falls in proportion. The pilot will measure this with a 2-week baseline diary before go-live and a comparison group of sellers who join later.

### 4.3 Emission factors (kg CO₂e avoided per kg of food)

| Category | Production footprint [3] | Dumpsite / landfill (net) [4] | Eaten by people (central) | Animal feed | Compost | Never made |
|---|---|---|---|---|---|---|
| Bread, pastries | 1.57 (wheat & rye) | 1.09 (bread) | 1.88 | 1.09 | 1.26 | 2.66 |
| Tomatoes | 2.09 | 0.25 (fruit & veg) | 1.30 | 0.25 | 0.42 | 2.34 |
| Peppers, vegetables | 0.53 (other vegetables) | 0.25 | 0.52 | 0.25 | 0.42 | 0.78 |
| Fruit | 0.86 (bananas) | 0.25 | 0.68 | 0.25 | 0.42 | 1.11 |
| Prepared meals | 4.45 (rice) | 0.55 (food waste, all) | 2.78 | 0.55 | 0.72 | 5.00 |
| Dairy | 3.15 (milk) | 0.53 (dairy) | 2.10 | no route | 0.69 | 3.68 |

**How each column is built:**
- **Eaten by people** = dumpsite emissions avoided + 50% of the production footprint. The 50% is because food people eat partly replaces food they would otherwise have bought. The **low** case uses 0%, the **high** case 100%.
- **Animal feed** = dumpsite emissions avoided only. Replacing commercial feed would add more, but we don't count it, to stay conservative.
- **Compost** = dumpsite emissions avoided + the net benefit of composting food waste, 0.17 kg CO₂e/kg [4].
- **Never made** = the whole production footprint + the dumpsite emissions avoided.

**Why the result is conservative:**
- The landfill factors are US national averages, which include landfill gas capture [4]. Lagos dumpsites have none, so real methane emissions per kg are likely **higher**.
- Production footprints are global averages [3], not Nigerian.
- These factors put rescued bread at about 1.9 kg CO₂e/kg. That is below FAO's global average for wasted food (3.3 Gt ÷ 1.3 Gt ≈ 2.5 kg CO₂e/kg) [1].

### 4.4 Money

- **Sellers recover:** discount sales plus what farms pay per kg.
- **Buyers save:** the discount on the normal price, about 45% on average.
- **Prevention, net:** production cost saved, minus revenue from sales lost to cutting too far, minus what the avoided leftovers would have earned on ReStocka.

## 5. Results (simulated pilot, steady state, annualised)

The window is 31 Aug – 29 Nov 2026 (91 days, after a 4-week adoption period), scaled to a year.

### 5.1 Where leftovers went

| Route | kg per year | Share | Confirmed by receiver | Seller income | CO₂e avoided (low / central / high) |
|---|---|---|---|---|---|
| Sold to people on ReStocka | 40,465 | 49% | 91% | ₦46.3 m | 24 / 62 / 100 t |
| Fed to farm animals | 19,823 | 24% | 86% | ₦3.2 m | 11 t |
| Composted | 10,758 | 13% | 48% | — | 7 t |
| Still binned | 12,113 | 15% | — | — | 0 |
| **Total** | **83,159** | | | **₦49.5 m** | **43 / 81 / 119 t** |

Compost has the lowest confirmed share: compost is often handled by the seller and so only reported. The pilot should push compost partners to confirm pickups with the code.

### 5.2 Prevention: what the forecast adds

The data-science notebook backtests the evening plan on 8 held-out weeks (section 5). With the gradient-boosting forecast and a cut equal to the forecast leftover, sellers would avoid **51% of leftovers** while losing **1.8% of sales**. Annualised for six sellers:
- **35 tonnes** of food not made;
- **₦6.7 million** net benefit to sellers;
- **51 t CO₂e** avoided (central case; range 35–67 t).

This credit is *net*: each kg not made also stops being a leftover that would have earned recovery credit. That is why the "high" recovery scenario gives the *lowest* prevention credit.

### 5.3 Before and after

In the simulation, the share of stock left over falls from 15.7% to 9.9% after go-live. **That drop is an assumption** about how quickly sellers follow the plan. It is reported only to show the comparison the pilot will run on real logs.

## 6. Scaling up (illustrative)

The six simulated sellers include two large bakery branches. Scaled linearly, at the central case:

| Sellers | Food kept from dumpsites per year | Meals | CO₂e avoided (recovery only) | Seller income from leftovers |
|---|---|---|---|---|
| 6 (pilot) | 71 t | 96,000 | 81 t | ₦49.5 m |
| 100 | ~1,200 t | ~1.6 m | ~1,350 t | ~₦825 m |
| 1,000 | ~12,000 t | ~16 m | ~13,500 t | ~₦8.3 bn |

These rows are a straight multiplication, not a forecast. Smaller sellers will have smaller volumes, and buyer demand and farm capacity limit how much can be recovered. The pilot's job is to measure the per-seller numbers for each seller type.

## 7. Contribution to the SDGs

| Goal | How ReStocka contributes |
|---|---|
| **12.3** Halve food waste at retail and consumer level | Measures and cuts seller-level waste. The ledger gives the kg evidence |
| **2.1** Access to safe, nutritious food | Discounted food for students and households near the seller |
| **13** Climate action | CO₂e avoided from food not made and food not dumped |
| **8.3 / 1** Livelihoods | Income recovered by small food businesses, many run by women traders |

## 8. Pilot measurement plan

1. **Baseline:** 2 weeks of evening diaries (produced, left, what happened to it) before go-live.
2. **Comparison group:** sellers who join 6–8 weeks later serve as the control.
3. **Ledger:** every outcome recorded with kg, ₦, time and confirmation status. Report confirmed and reported figures separately.
4. **Spot checks:** weekly weigh-ins at two sellers to check unit weights (`unit_kg`).
5. **Replace assumptions:** local unit weights and prices from the field; Nigerian factors if available; actual dumpsite practice in Lagos.
6. **Report monthly:** the app's ESG CSV export gives kg, CO₂e and ₦ by route with formulas.

## 9. Limits

- **Simulated data:** real seller behaviour, demand for discounted food and farm capacity are unknown until the pilot.
- **CO₂e credits depend on the counterfactual** (section 4.2) and on the displacement share (0–100%), which is why a range is given.
- **Feed displacement isn't credited,** and the landfill factors assume gas capture. Both make the estimate conservative.
- **A meal is taken as 420 g of food** (the app's convention).
- **Buyer savings** assume buyers would otherwise have paid full price for similar food.

## Sources

1. FAO (2013). *Food wastage footprint: Impacts on natural resources.* Press release: [Food waste harms climate, water, land and biodiversity](https://www.fao.org/newsroom/detail/Food-waste-harms-climate-water-land-and-biodiversity-new-FAO-report/en).
2. UNEP (2024). *Food Waste Index Report 2024.* Press release: [World squanders over 1 billion meals a day](https://www.unep.org/index.php/news-and-stories/press-release/world-squanders-over-1-billion-meals-day-un-report).
3. Poore, J. & Nemecek, T. (2018). Reducing food's environmental impacts through producers and consumers. *Science* 360(6392), 987–992. Data via Our World in Data, [Greenhouse gas emissions per kilogram of food product](https://ourworldindata.org/grapher/ghg-per-kg-poore) (CC BY 4.0).
4. US EPA (2023). *WARM Version 16: Food Waste chapter*, Exhibits 1-10, 1-43 and 1-46: net emissions in MTCO₂e per short ton, converted at 907.185 kg per short ton. [warm_organic_materials_v16_dec.pdf](https://www.epa.gov/system/files/documents/2023-12/warm_organic_materials_v16_dec.pdf).

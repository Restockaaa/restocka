# ReStocka: project proposal

**Sell it before it spoils. Stock smarter next week.**

ReStocka is waste-prevention software for Lagos food sellers, with a surplus marketplace built in. It predicts how much food each seller will have left tomorrow so they make less of it. It also gives every leftover kilo somewhere to go: first to people at a discount, then to farms as animal feed or to compost, and never to the dumpsite.

Those same daily records do one more job: they make informal food businesses visible to lenders. ReStocka turns each seller's logs into a **credit-readiness score**, a **green rating** and a **statement they can take to a lender**, so a trader with no bank records can show steady sales and careful stock control.

| | |
|---|---|
| Live prototype | https://userestocka.vercel.app (demo mode: one-tap demo accounts on the Log in page) |
| Code | GitHub, `Restockaaa/restocka` |
| Track | **Track 2: Finance.** Fintech that expands access to finance and grows small businesses while rewarding resource-efficient production and responsible consumption |
| Team | Team 383: Paul Femi-Adejobi (Product & Development), Chibuike Daniel Ogbodo (Data Science & ML), Mariam Muhammed (Product Design & Research) |

---

## Why the Finance track

The Finance track asks how fintech can expand access to financial services and support business growth while encouraging responsible consumption, resource-efficient production and sustainable investment. ReStocka answers each part:

| The track asks for | ReStocka |
|---|---|
| A model that predicts which businesses are likely to qualify for and use formal finance | A credit-readiness scorecard trained to predict on-time repayment of a 13-week working-capital loan from a seller's own records ([notebook](../data-science/notebooks/restocka_credit_readiness.ipynb)) |
| Expanded access to financial services | A shareable business-records statement, digital payments for surplus sales, and an indicative working-capital amount for ready sellers |
| Business growth | Sellers recover money from food they used to bin, and make less of what doesn't sell |
| Resource-efficient production | The evening plan cuts overproduction; waste is measured against what is normal for each trade |
| Responsible consumption | Surplus food sold at a discount to people, then to farms and compost, never the dumpsite |
| Capital directed to sustainable businesses and transparent environmental performance | A green rating (A–D) for green-loan pricing, and CO₂e per seller from cited factors |

## 1. Problem statement

**Lagos food sellers throw away good food every day, and lose money doing it.** This affects bakeries, market traders, small restaurants and supermarkets alike:
- a bakery that bakes 600 loaves can have 40–80 left at closing;
- a Mile 12 tomato trader watches soft tomatoes turn unsellable in the heat;
- a restaurant has cooked jollof that must be eaten within hours.

Most of this food ends up in open dumpsites, where it rots and releases methane.

The evidence points the same way at every level:
- **Global:** UNEP estimates 1.05 billion tonnes of food was wasted in households, food service and retail in 2022, about 19% of the food available to consumers [1]. FAO puts the carbon footprint of food wastage at about 3.3 billion tonnes of CO₂e a year [2].
- **Nigeria, households:** press coverage of UNEP's 2024 report gives about 113 kg of household food waste per person per year, the highest estimate in Sub-Saharan Africa (medium confidence) [3].
- **Nigeria, tomatoes:** PwC estimated that about 45% of fresh tomatoes produced in Nigeria were lost each year [4]. Field studies find losses of 12–27% at individual stages of the chain [5].
- **Measured data on retail and market waste in Nigeria is scarce.** That makes the problem hard to manage and hard to fund.

**Why it keeps happening.** There are three root causes:

1. **Sellers can't see it coming.** They prepare from habit (bakeries bake extra on Mondays), and they don't account for rain, paydays or holidays, which change how many customers come.
2. **Leftovers have nowhere to go.** There is no quick, trusted way to sell leftovers cheaply before closing, and no reliable buyer for food that is no longer fit for people but still fine for animals.
3. **Nobody measures it.** Without numbers, sellers can't see what waste costs them, and supermarkets can't report it.

## 2. Objectives

**For the hackathon (done):**
1. Build a working product that lets a seller list leftovers in seconds, including by WhatsApp-style message or photo, and lets buyers and farms reserve and collect them safely.
2. Use AI and data where they change decisions: forecast leftovers, parse messy listings, grade produce photos, and write each seller's evening plan.
3. Measure every outcome in an event ledger, so every impact figure is traceable.
4. Show the data-science work in the open: dataset, cleaning, model and backtest.
5. Turn the same records into finance: a credit-readiness scorecard, a green rating and a lender statement each seller controls.

**For a 90-day pilot in Yaba, Surulere and Mile 12** (targets to confirm):

| Objective | Target by day 90 |
|---|---|
| Active sellers | 50 |
| Less expired stock per active seller (vs their first 2 weeks) | ≥ 25% |
| Listed food that sells (to people or farms) | ≥ 70% |
| Food kept from dumpsites | 5,000 kg a week |
| Buyer no-shows | < 5% |
| Sellers who change production after advice | ≥ 30% |
| Paying Pro or Enterprise customer | ≥ 1 |
| Lender partner accepting ReStocka statements | 1 |
| Sellers who share a statement with a lender | ≥ 20 |
| Published impact report | 1 |

## 3. Proposed solution

ReStocka works at three points in a seller's day:

| | What the seller sees | What happens |
|---|---|---|
| **Prevent** (evening) | "Tomorrow's plan" on the dashboard and as a WhatsApp message, in English or Pidgin: *"Monday: make 531 Agege bread, not 605."* | A forecast of tomorrow's leftovers for each product, plus what buyers nearby searched for and couldn't find |
| **Recover for people** (during the day) | List leftovers in one tap, by typing a WhatsApp-style message, or with a photo | Prices drop automatically as closing approaches. Buyers reserve, pay, and collect with a one-time pickup code |
| **Recover for animals or compost** (at the cutoff) | Choose a fallback when listing: farms or compost, feed only, compost only, or "I'll handle it" | Unsold food is offered automatically to farms with standing orders (pig, poultry, fish) or to compost makers |

**What the prototype does today:**
- **Seller tools:**
  - quick listing from a WhatsApp-style text such as *"20 crate tomato, soft small, must go before 6"*;
  - photo freshness grading (Fresh / Soft / Animals or compost only);
  - automatic price drops by food type;
  - pickup-code check, including handing over less than was reserved;
  - spoilage log.
- **Buyer tools:** list and map of deals near you, sorted by distance; a 15-minute hold while the buyer pays; a pickup code only the buyer sees; a personal impact counter.
- **Farm tools:** standing orders with weekly kg limits; automatic offers at the cutoff.
- **Insights:**
  - KPIs, each showing its formula and data window;
  - a 7-day leftover forecast with backtest error;
  - "What buyers want": searches, unmet searches and suggestions;
  - a breakdown by recovery route, split into amounts confirmed by the receiver and amounts reported by the seller;
  - a CSV export for ESG reports.
- **Finance** (for sellers):
  - a ReStocka Score: credit-readiness band A–D, the estimated chance of repaying a 13-week loan on time, and an indicative working-capital amount;
  - what's helping the score and what to improve, in plain words;
  - a green rating from waste and recovery, with a green-loan eligibility flag;
  - a printable business-records statement for a lender, marking which figures a buyer or farm confirmed;
  - nothing leaves ReStocka unless the seller downloads or sends it.
- **Accounts and security:**
  - phone sign-in with one-time codes, and roles for seller, buyer, farm and admin;
  - every action is checked on the server;
  - data is stored in Supabase Postgres with row-level security.
- **Food safety built in:**
  - cooked meals expire a set number of hours after cooking;
  - dairy, meat and fish must be chilled to list;
  - meat is never offered to pig farms (African swine fever);
  - a photo is required for produce and prepared food.

**Built for how Lagos sellers work.** Phone numbers, not passwords. A WhatsApp-style channel for traders who won't fill in web forms. Pidgin in the evening message. Pages that work on a cheap Android phone.

**Not live yet:**
- payments are simulated (Paystack or Flutterwave test mode comes next);
- WhatsApp and SMS sending need a messaging provider;
- delivery is pickup-only.

## 4. AI and data

| Feature | How it works | Evidence |
|---|---|---|
| Leftover forecast | Gradient-boosted trees on the seller's recent history, weekday, payday window, holidays and rain | On 8 held-out weeks, error falls from 84% (the prototype's simple forecast) to 65%, better for every seller type [6] |
| Evening plan | Facts computed by code, worded by Claude in English and Pidgin; falls back to templates if AI is off | Backtest: cutting by the forecast avoids 51% of leftovers while losing 1.8% of sales [6] |
| WhatsApp listing parser | Claude turns messy text into a listing draft; offline rules as fallback | Live in the prototype (see note below) |
| Photo grading | Claude vision grades produce photos and sets the price; offline rules as fallback | Live in the prototype (see note below) |
| Credit readiness | Logistic scorecard on the seller's records: weeks of records, days logged, sales steadiness, waste vs normal for the trade, waste trend, share of leftovers kept from the bin, buyer rating, sales size | On a simulated book of 4,000 loans: test AUC 0.81 vs 0.61 for what a lender sees today; at a 10% late-payment limit, 78% of applicants qualify vs 24% |
| Demand insights | Buyer searches and deals opened, mapped to products ("dodo" → plantain); shows what's wanted but missing nearby | Live, with labelled sample data |

*Note:* the Claude-powered features run when an Anthropic API key is configured. Without one (as on the public demo today), the same screens use the built-in rules, and the evening plan says "Smart rules · AI off".

The data-science work is open:
- a year of seller logs for six sellers, simulated with every assumption stated;
- cleaning rules with counts of every fix;
- exploratory analysis;
- the model and its model card.

The simulated data shows the method; the pilot will provide the evidence. The same applies to the credit model: its loan outcomes are simulated from stated assumptions, so the scores show that the pipeline works, not that these records predict real repayment. In the pilot, a partner lender shares repayment status for sellers who opt in, and the scorecard is refitted on real outcomes.

## 5. Expected impact

These are estimates for six sellers in steady use, based on simulated data and published emission factors (full method in [`impact-assessment.md`](impact-assessment.md)):

| Per year | Six sellers |
|---|---|
| Leftover food kept from dumpsites | 71 tonnes (85% of leftovers) |
| Meals eaten by people | about 96,000 |
| Money sellers recover | ₦49.5 million |
| Money buyers save | ₦37.9 million |
| CO₂e avoided | about 130 tonnes in the central case: 81 t from recovery, 51 t from food never made |

ReStocka contributes to **SDG 12.3** (halve food waste), **2.1** (access to food) and **13** (climate action). Every batch logged also builds the measured retail waste data that Nigeria currently lacks.

**Financial inclusion.** Each active seller builds a verifiable record of sales and stock control. In the simulated loan book, lenders using these records could approve about three times as many applicants (78% vs 24%) at the same 10% late-payment limit, and more in every business type and size band. That figure is illustrative until the lender pilot; the target is that sellers who need working capital can show a lender evidence instead of a promise. It also contributes to **SDG 8.3** (access to financial services for micro and small businesses).

## 6. Business model

The figures below are assumptions to test in the pilot.

| Revenue line | Who pays | Price |
|---|---|---|
| Transaction fee | Seller, from money they would otherwise lose | 8% on sales to people, 5% on bulk sales to farms |
| Pro | Growing bakeries, restaurants | ₦15,000 per branch per month (forecasts, plans, staff accounts) |
| Enterprise | Supermarket chains, distributors | From ₦150,000 per month (multi-branch benchmarks, ESG exports, API) |
| Lender partnerships | Microfinance banks, fintech lenders | Referral fee per loan made to a seller who chose to share their statement (seller data is never sold) |
| Later | FMCG brands, agencies, CSR programmes | Waste-data reports, sponsored food-bank programmes |

**Worked example, one bakery:** 50 leftover loaves a day at ₦700, with 80% selling, is about ₦28,000 recovered a day. The 8% fee comes to about ₦67,000 a month for ReStocka, and the bakery keeps about ₦770,000 a month it used to throw away.

## 7. Implementation plan

| Weeks | Step |
|---|---|
| 1–2 | **Buyers first.** Sign 3 farm or compost buyers and 1 food bank on standing orders, so every seller has a guaranteed outlet |
| 2–4 | **Supply in one cluster.** Onboard 20 bakeries (Yaba, Surulere) and 30 traders (Mile 12) through market association leaders and field agents; 0% fees for 60 days. Run 2-week baseline waste diaries |
| 4–8 | **Consumer demand.** Campus ambassadors at UNILAG and Yaba College of Technology; WhatsApp groups per area. Connect payments and the WhatsApp provider |
| 8–12 | **First paying customer.** Use pilot data to sell a supermarket chain a branch-level waste audit. Sign one microfinance bank or fintech lender to accept ReStocka statements, with better rates for green-rated sellers. Publish the first impact report |

**What we need:**
- pilot partners: market associations, farms, a food bank and one supermarket chain;
- funding for field agents and messaging costs;
- a payment-gateway startup programme;
- legal review of food-resale rules (NAFDAC, Lagos State) and of the Nigeria Data Protection Act.

## 8. Why ReStocka is different

Several Nigerian teams pitch consumer surplus-meal apps. ReStocka differs in three ways:
- **It sits upstream, inside the seller's stock decisions.** It prevents waste instead of only redistributing it.
- **Guaranteed off-take.** Farms and compost makers on standing orders take what people don't buy.
- **It makes informal sellers bankable.** The records that cut waste also show a lender steady sales and careful stock control, with buyer-confirmed figures marked.
- **Its data compounds.** Every day of logs improves each seller's forecast, and competitors can't copy that history.

| Player | What it does | How ReStocka differs |
|---|---|---|
| Chowberry | Routes surplus to low-income households and NGOs | Commercial first; farm and compost market; seller software |
| Consumer surplus-meal apps (e.g. Manna, Didiya) | Sell restaurant surplus to consumers | Business buyers, market traders, forecasting |
| Vendease | Procurement for restaurants | A possible partner: it sells fresh stock, we handle surplus |

## 9. Main risks

| Risk | Mitigation |
|---|---|
| Sellers fear discounts cheapen their brand | Leftovers released only near closing; data showing net revenue gain |
| Buyer no-shows | Pay to reserve; no-show fee; deposits for repeat offenders |
| Food safety incident | Rules enforced in the product, photo checks, ratings, clear terms of service |
| Low digital literacy | WhatsApp-style listing, field agents, market-association onboarding |
| Empty marketplace at launch | One area at a time; farm buyers signed first |
| Animal disease (African swine fever) | Hard block on meat for pig farms |
| Credit score misused or gamed | Seller decides who sees the statement; buyer- and farm-confirmed figures marked separately; ReStocka shows readiness, the lender decides; fairness checked by business type and size, refitted on real outcomes |

## 10. Submission map

| Deliverable | Where |
|---|---|
| Project proposal | this document |
| Dataset | [`data-science/data/`](../data-science/data/), [`DATA_DICTIONARY.md`](../data-science/DATA_DICTIONARY.md) |
| Notebook and scripts | [`data-science/notebooks/`](../data-science/notebooks/restocka_surplus_forecast.ipynb), [`generate_dataset.py`](../data-science/generate_dataset.py) |
| Credit-readiness model (Finance track) | [`restocka_credit_readiness.ipynb`](../data-science/notebooks/restocka_credit_readiness.ipynb), [`generate_credit_dataset.py`](../data-science/generate_credit_dataset.py), [`CREDIT_MODEL_CARD.md`](../data-science/models/CREDIT_MODEL_CARD.md); `/finance` on the live prototype |
| Machine learning model | [`data-science/models/`](../data-science/models/MODEL_CARD.md) |
| Interactive dashboard | `/insights` on the live prototype |
| Working prototype | https://userestocka.vercel.app |
| GitHub repository | `Restockaaa/restocka` ([`README.md`](../README.md)) |
| Impact assessment | [`impact-assessment.md`](impact-assessment.md) |

## Sources

1. UNEP (2024), *Food Waste Index Report 2024*: [press release](https://www.unep.org/index.php/news-and-stories/press-release/world-squanders-over-1-billion-meals-day-un-report).
2. FAO (2013), *Food wastage footprint*: [press release](https://www.fao.org/newsroom/detail/Food-waste-harms-climate-water-land-and-biodiversity-new-FAO-report/en).
3. Nigeria household figure as reported in coverage of UNEP's 2024 report: [Pulse](https://www.pulse.ug/story/10-african-countries-that-waste-the-most-food-in-2024-2024073112490978980). Check against the report's country annex before quoting as official.
4. PwC Nigeria (2017), *X-raying the Nigerian tomato industry*: [PDF](https://www.pwc.com/ng/en/assets/pdf/nigeria-tomato-industry.pdf).
5. IFDC, *Scoping and Mapping of Postharvest Losses, HortiNigeria*: [PDF](https://ifdc.org/wp-content/uploads/2024/01/Scoping-and-Mapping-of-Postharvest-Losses-HortiNigeria.pdf).
6. ReStocka data-science notebook and model card (simulated data): [`data-science/`](../data-science/README.md).

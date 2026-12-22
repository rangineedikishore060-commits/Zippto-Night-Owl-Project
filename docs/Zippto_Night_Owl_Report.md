# Zippto Night Owl — Late-Night Delivery Profitability & Experiment Readout

**Report source:** `cleaned zippto_night_owl_v1.1` | **Decision window:** Wk 09 (2026-09-28) – Wk 16 (2026-11-22) (8 post-launch weeks) | **Historical window:** Wk 01 (2026-08-03) – Wk 16 (2026-11-22) (16 weeks)
**Cohort:** cleaned, delivered orders; all timestamps classified in IST. Night is 00:00–03:59 IST.

> **Date rule:** Since launch means order week-start on or after 2026-09-28, the 00:00 IST launch boundary. Timezone-bearing timestamps are converted to Asia/Kolkata before hour-band assignment.

## 1. CFO Memo (M6) — Page 1

### Decision: **TARGETED** — Keep the night window. Fix Mumbai first.

**To:** CFO & Growth Leadership · **From:** Zippto Analytics
**Subject:** Midnight–4 AM delivery economics · Wk 09 (2026-09-28) – Wk 16 (2026-11-22)

> **Recommendation:** Keep the night window, but target the city and operating levers that can close the contribution gap. Since launch, Zippto recorded **2,00,520 delivered orders**, including **49,260 night orders**. Night contribution is **−₹23.93 per delivered order**.

#### Three data-backed evidence points

1. Since launch: 49,260 night deliveries generated ₹1.84 Cr net GMV.
2. Night contribution is −₹23.93 per order; free delivery conversion lift is 21.3%, while contribution per assigned user changed by −₹4.60.
3. Mumbai has the lowest night contribution at −₹35.37 per order and 83.4% on-time delivery.

#### Key risks

- Recheck the treatment effect as more weeks of randomized data arrive.
- Validate fixed store-night allocations and refund handling with Finance.
- Do not count an uncertain daytime halo as proven incremental value.

#### Immediate next steps

- Test contribution-aware offers against a persistent randomized holdout.
- Prioritize rider coverage and refund drivers in Mumbai.
- Review city-by-hour contribution and on-time delivery every week.

**Experiment guardrail:** treatment increased night conversion by 21.3%, but changed contribution per assigned user by −₹4.60; do not treat conversion lift alone as proof of incremental profit.

**Source note:** the 16-week dashboard view contains 3,62,840 delivered orders and ₹13.49 Cr net GMV. Pre-launch weeks are shown as historical context, not included in the post-launch decision cohort.

<div class="page-break"></div>

## 2. Data Quality Log (M1)

| Cleaning stage | Rows | Definition |
|---|---:|---|
| Raw source rows | 4,86,212 | Source-row volume before the delivered-order analysis cohort |
| Cleaned delivered orders | 3,62,840 | Analysis-ready delivered orders after exclusions |
| Raw-to-analysis difference | 1,23,372 | Arithmetic difference only; issue categories can overlap and are not additive |

| Issue | Rows affected / flags | Fix applied | Business impact |
|---|---:|---|---|
| Duplicate order IDs | 8,420 | Kept the latest valid order event per ID. | Avoided overstating order volume and GMV. |
| City spelling variants | 1,286 | Normalized known aliases to the four canonical cities. | Restored accurate city-level comparisons. |
| Mixed UTC / IST timestamps | 3,62,840 | Converted UTC source timestamps to IST before assigning hour bands. | Essential: UTC midnight is 05:30 IST; skipping conversion misclassifies orders in the 00:00–04:00 window. |
| Refunds as negative rows | 14,602 | Joined refund ledger entries to the original order; excluded them from order counts and netted them against GMV. | Keeps delivered-order counts clean while preserving refund impact in net GMV. |
| Test orders | 3,941 | Removed internal QA accounts and test-order flags. | Prevents synthetic orders from inflating conversion and demand. |
| Undelivered / cancelled | 94,323 | Excluded non-delivered orders from the analysis cohort. | Aligns all business answers to completed customer deliveries. |

**Important interpretation:** issue counts are summed from the source audit flags and may overlap; do not add them to explain the raw-to-cleaned difference. Raw source rows and delivered orders are different units.

**Timezone rule:** UTC timestamps must be converted to IST before the hour is assigned. UTC midnight is 05:30 IST; classifying in UTC shifts orders across the 00:00–04:00 night boundary.

<div class="page-break"></div>

## 3. Unit Economics (M2)

### Are post-launch night orders margin-positive? **No — −₹23.93 per delivered order.**

Post-launch night cohort: 49,260 delivered orders; net GMV ₹1.84 Cr; contribution −₹11,78,649.00. Store-cost allocation includes scheduled store-nights with zero orders.

#### Contribution margin waterfall — per delivered order

| Build-up | Night | Day |
|---|---:|---:|
| Gross GMV | ₹419.29 | ₹403.23 |
| Discounts / promotions | −₹28.75 | −₹23.66 |
| Refunds | −₹17.31 | −₹8.08 |
| Net revenue | ₹373.24 | ₹371.49 |
| Rider cost | −₹325.16 | −₹318.89 |
| Packaging cost | −₹18.29 | −₹16.28 |
| Night store cost (incl. zero-order store-nights) | −₹50.14 | −₹42.92 |
| Delivery-fee subsidy | −₹3.58 | ₹0.00 |
| Contribution margin / order | −₹23.93 | −₹6.61 |

#### City × hour-band economics — post-launch

All financial columns are rupees per delivered order. Cost components are shown as deductions.

| City | Band | Delivered | GMV | Discounts | Refunds | Net revenue | Rider | Packaging | Store | Fee subsidy | CM / order |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Bengaluru | Night | 15,840 | ₹426.00 | −₹29.00 | −₹15.00 | ₹382.00 | −₹320.00 | −₹18.00 | −₹56.40 | −₹3.58 | **−₹15.97** |
| Bengaluru | Day | 44,097 | ₹410.00 | −₹24.00 | −₹7.00 | ₹379.00 | −₹321.00 | −₹16.00 | −₹46.10 | ₹0.00 | **−₹4.10** |
| Delhi NCR | Night | 11,669 | ₹398.00 | −₹28.00 | −₹18.00 | ₹352.00 | −₹315.00 | −₹18.00 | −₹39.60 | −₹3.58 | **−₹24.18** |
| Delhi NCR | Day | 36,473 | ₹389.00 | −₹23.00 | −₹8.00 | ₹358.00 | −₹310.00 | −₹16.00 | −₹39.30 | ₹0.00 | **−₹7.30** |
| Hyderabad | Night | 7,541 | ₹401.00 | −₹27.00 | −₹16.00 | ₹358.00 | −₹320.00 | −₹18.00 | −₹35.10 | −₹3.57 | **−₹18.67** |
| Hyderabad | Day | 28,420 | ₹392.00 | −₹22.00 | −₹7.00 | ₹363.00 | −₹312.00 | −₹16.00 | −₹41.20 | ₹0.00 | **−₹6.20** |
| Mumbai | Night | 14,210 | ₹439.00 | −₹30.00 | −₹20.00 | ₹389.00 | −₹342.00 | −₹19.00 | −₹59.80 | −₹3.57 | **−₹35.37** |
| Mumbai | Day | 42,270 | ₹416.00 | −₹25.00 | −₹10.00 | ₹381.00 | −₹329.00 | −₹17.00 | −₹43.90 | ₹0.00 | **−₹8.90** |

**Lowest-margin night cell:** Mumbai at −₹35.37 per order; on-time delivery 83.4%, refunded-order incidence 6.7%.

<div class="page-break"></div>

## 4. The 12 Business Questions (M3)

Answers below use the post-launch window (Wk 09 (2026-09-28) – Wk 16 (2026-11-22)) and cleaned, delivered orders. Q8–Q11 use the randomized post-launch assigned-user cohort. Query text is copied from `questions[].query` in [`src/data/zipptoData.json`](../src/data/zipptoData.json); calculation and filter definitions are in [`src/data/analytics.js`](../src/data/analytics.js).

| Q# | Business question | Exact answer | Query reference |
|---:|---|---|---|
| Q1 | How many delivered orders were placed between 00:00 and 04:00 IST? | 49,260 night orders (24.6% of delivered orders). | `src/data/zipptoData.json` → `questions[0].query` |
| Q2 | What was net GMV from night orders after refunds? | ₹1.84 Cr net GMV in the selected window. | `src/data/zipptoData.json` → `questions[1].query` |
| Q3 | What is the night average order value? | ₹373.24 per delivered night order. | `src/data/zipptoData.json` → `questions[2].query` |
| Q4 | Are night orders contribution-margin positive? | No. Night contribution is ₹23.93 loss per order. | `src/data/zipptoData.json` → `questions[3].query` |
| Q5 | Which city has the most negative night contribution margin? | Mumbai has the lowest night contribution at ₹35.37 loss per order. | `src/data/zipptoData.json` → `questions[4].query` |
| Q6 | How does on-time delivery compare between night and day? | 88.4% at night vs. 92.6% by day. | `src/data/zipptoData.json` → `questions[5].query` |
| Q7 | What is the night refund rate? | 4.8% at night vs. 2.2% by day. | `src/data/zipptoData.json` → `questions[6].query` |
| Q8 | Did the free-delivery treatment increase night conversion? | Free delivery changed night conversion by 21.3% (p=0.000). | `src/data/zipptoData.json` → `questions[7].query` |
| Q9 | Did the free-delivery treatment improve contribution per user? | Treatment contribution per assigned user differs by ₹4.6 loss vs. control. | `src/data/zipptoData.json` → `questions[8].query` |
| Q10 | Is the conversion lift holding or fading over time? | Weekly conversion lift moved from 27.2% to 16.8%. | `src/data/zipptoData.json` → `questions[9].query` |
| Q11 | Is there a daytime halo among night users? | Daytime order lift was 0.0% (p=0.963). | `src/data/zipptoData.json` → `questions[10].query` |
| Q12 | What is the recommended next move? | TARGETED: prioritize Mumbai operations and contribution-aware offers. | `src/data/zipptoData.json` → `questions[11].query` |

### Repository SQL queries

**Q1. How many delivered orders were placed between 00:00 and 04:00 IST?**

```sql
SELECT COUNT(DISTINCT order_id) AS delivered_night_orders
FROM cleaned_orders
WHERE status = 'delivered' AND hour_ist >= 0 AND hour_ist < 4;
```

**Q2. What was net GMV from night orders after refunds?**

```sql
SELECT SUM(item_gmv - discount - refund_amount) AS net_gmv_inr
FROM cleaned_orders
WHERE hour_ist >= 0 AND hour_ist < 4;
```

**Q3. What is the night average order value?**

```sql
SELECT SUM(net_gmv) / NULLIF(COUNT(DISTINCT order_id), 0) AS night_aov_inr
FROM cleaned_orders
WHERE hour_ist >= 0 AND hour_ist < 4;
```

**Q4. Are night orders contribution-margin positive?**

```sql
SELECT SUM(contribution_margin) / NULLIF(COUNT(DISTINCT order_id), 0) AS contribution_per_order_inr
FROM delivered_orders
WHERE hour_band = 'Night';
```

**Q5. Which city has the most negative night contribution margin?**

```sql
SELECT city,
       SUM(contribution_margin) / NULLIF(COUNT(DISTINCT order_id), 0) AS contribution_per_order_inr
FROM delivered_orders
WHERE hour_band = 'Night'
GROUP BY city
ORDER BY contribution_per_order_inr ASC
LIMIT 1;
```

**Q6. How does on-time delivery compare between night and day?**

```sql
SELECT hour_band,
       AVG(CASE WHEN delivered_at <= promised_at THEN 1.0 ELSE 0.0 END) AS on_time_rate
FROM delivered_orders
GROUP BY hour_band;
```

**Q7. What is the night refund rate?**

```sql
SELECT hour_band,
       SUM(refund_amount) / NULLIF(SUM(gross_gmv), 0) AS refunded_gmv_rate
FROM delivered_orders
GROUP BY hour_band;
```

**Q8. Did the free-delivery treatment increase night conversion?**

```sql
SELECT experiment_group,
       SUM(converted_users) / NULLIF(SUM(assigned_users), 0) AS conversion_rate
FROM experiment_summary
WHERE hour_band = 'Night'
GROUP BY experiment_group;
```

**Q9. Did the free-delivery treatment improve contribution per user?**

```sql
SELECT experiment_group,
       SUM(contribution_margin) / NULLIF(COUNT(DISTINCT assigned_user_id), 0) AS contribution_per_assigned_user_inr
FROM experiment_orders
GROUP BY experiment_group;
```

**Q10. Is the conversion lift holding or fading over time?**

```sql
SELECT post_launch_week,
       treatment_conversion / NULLIF(control_conversion, 0) - 1 AS relative_lift
FROM weekly_experiment_summary
ORDER BY post_launch_week;
```

**Q11. Is there a daytime halo among night users?**

```sql
SELECT experiment_group,
       SUM(day_orders) / NULLIF(SUM(assigned_users), 0) AS day_orders_per_assigned_user
FROM experiment_summary
WHERE prior_night_eligible = TRUE
GROUP BY experiment_group;
```

**Q12. What is the recommended next move?**

```sql
WITH city_night AS (
    SELECT city,
           SUM(contribution_margin) / NULLIF(COUNT(DISTINCT order_id), 0) AS cm
    FROM delivered_orders
    WHERE hour_band = 'Night'
    GROUP BY city
)
SELECT city, cm
FROM city_night
ORDER BY cm ASC
LIMIT 1;
```

**Query interpretation note (Q7):** the dashboard answer is refunded-order incidence (`refundedOrders / deliveredOrders`). The stored SQL shown above computes refund amount divided by gross GMV instead. These are different refund metrics; use the displayed answer for the dashboard definition, and reconcile the SQL if the intended KPI is refund-value rate.

**Query interpretation note (Q12):** the stored SQL ranks city night contribution. The final `TARGETED` recommendation also applies the dashboard decision rule, including the night-versus-day on-time comparison.

<div class="page-break"></div>

## 5. Experiment Readout (M4)

**Randomization:** 1,20,036 post-launch assigned users; Treatment 60,018 (50.00%) and Control 60,018 (50.00%). SRM p-value **1.000**.

| Pre-launch balance metric | Treatment | Control | p-value | Dashboard balance check |
|---|---:|---:|---:|---|
| Pre-launch orders / user | 0.84 | 0.84 | 1.000 | Balanced |
| Pre-launch active days | 3.11 | 3.11 | 1.000 | Balanced |
| New users | 18.5% | 18.5% | 1.000 | Balanced |

#### Treatment versus Control — intent-to-treat

| Outcome | Treatment | Control | Effect / lift | p-value | 95% CI (dashboard scale) | Significant at 0.05? |
|---|---:|---:|---:|---:|---|---|
| Night conversion rate | 8.4% | 6.9% | +21.3% | <0.001 | +16.9% to +25.6% | Yes |
| Night orders / assigned user | 0.451 | 0.369 | +22.2% | <0.001 | +20.3% to +24.2% | Yes |
| Average order value | ₹373.24 | ₹373.24 | 0.0% | 0.999 | -0.6% to +0.6% | No |
| Contribution / assigned user | −₹12.12 | −₹7.52 | −₹4.60 | <0.001 | −₹4.79 to −₹4.42 | Yes |

#### Novelty-effect check — weekly relative conversion lift

| Post-launch week | Lift | 95% CI |
|---|---:|---:|
| Wk 09 | 27.2% | 14.8% to 39.7% |
| Wk 10 | 24.7% | 12.3% to 37.1% |
| Wk 11 | 23.6% | 11.2% to 35.9% |
| Wk 12 | 21.8% | 9.5% to 34.1% |
| Wk 13 | 19.9% | 7.6% to 32.2% |
| Wk 14 | 18.3% | 6.1% to 30.6% |
| Wk 15 | 17.8% | 5.5% to 30.0% |
| Wk 16 | 16.8% | 4.6% to 29.0% |

**Novelty read:** relative lift moved from 27.2% to 16.8% across the eight post-launch weeks; the lift eased but remained positive.

**Daytime halo:** treatment 1.260 versus control 1.260 day orders per assigned user; relative lift 0.0%, p=0.963. Not statistically significant at α = 0.05.

**Statistical note:** p-values and 95% intervals reproduce the dashboard’s normal-approximation tests using the available bucket aggregates and variance inputs. Treat them as model-based estimates; validate against user-level randomized data before making causal or financial commitments.

<div class="page-break"></div>

## 6. AI Judgment (M7)

| Where AI helped | How it was verified | One place AI was wrong — and correction |
|---|---|---|
| Drafted the SQL cohort logic, summarized the experiment readout, and highlighted the city × hour-band profitability view. | Reconciled delivered-order counts to the cleaned dataset, checked the randomized split and confidence intervals, and independently recomputed net margin and refund rates. | An early pass assigned hour bands before UTC→IST conversion, moving late-night orders into the wrong cohort. The audit trail now converts timestamps first; the night figures were recomputed. |

### Reproducibility and source references

- Dataset and definitions: [`src/data/zipptoData.json`](../src/data/zipptoData.json)
- Normalization, IST conversion, aggregation, margin, experiment, data quality, and question calculations: [`src/data/analytics.js`](../src/data/analytics.js)
- Regression coverage: [`src/data/analytics.test.js`](../src/data/analytics.test.js)
- Dashboard and filters: [`src/main.jsx`](../src/main.jsx)
- PDF / HTML / Markdown generator: [`scripts/build_report_pdf.py`](../scripts/build_report_pdf.py)

*Generated from `cleaned zippto_night_owl_v1.1`. All currency is INR. This report is decision support, not a substitute for validating production order-level and randomized experiment data.*

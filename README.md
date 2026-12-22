# Zippto Night Owl

Executive analytics dashboard for late-night delivery profitability and the free-delivery experiment. The application is a static React/Vite site; analytics are derived in the browser from `src/data/zipptoData.json` and any rows appended through the upload control.

## Run locally

```bash
npm install
npm run dev
```

Run the analytics regression tests with `npm test`. Create a production build with `npm run build`, then preview it with `npm run preview`.

## Build the Round 2 report

The committed report in `docs/` is generated from the same analytics engine and data used by the dashboard. With Node.js and Python available:

```bash
python -m pip install -r scripts/requirements-report.txt
python scripts/build_report_pdf.py
```

The generator refreshes `docs/Zippto_Night_Owl_Report.md`, the printable `docs/Zippto_Night_Owl_Report.html`, and `docs/Zippto_Night_Owl_Report.pdf`. The PDF uses ReportLab; metrics and answers are computed through `src/data/analytics.js`.

## Update the data

Replace the `orders` array in `src/data/zipptoData.json` to make new source data the default. Keep the `metadata`, `stores`, `auditIssues`, `questions`, and `aiJudgment` sections, or update those alongside the source data if the source changes.

The **Upload / Append** control accepts CSV files and JSON arrays (or an object with an `orders` array). Uploaded rows are added to the current page session; refreshing the page restores the bundled JSON. Invalid files and row errors are shown in the dashboard.

### Supported row formats

**Weighted bucket rows** are suitable for large cleaned datasets and match the bundled sample:

```json
{
  "recordType": "bucket",
  "weekStart": "2026-10-05",
  "city": "Bengaluru",
  "storeId": "blr-central",
  "zoneName": "Central & Indiranagar",
  "latitude": 12.9716,
  "longitude": 77.5946,
  "hourBand": "Night",
  "experimentGroup": "Treatment",
  "sourceRows": 1200,
  "confirmedOrders": 900,
  "deliveredOrders": 850,
  "lateOrders": 42,
  "cancelledOrders": 30,
  "refundedOrders": 15,
  "grossGmv": 350000,
  "discounts": 18000,
  "refundAmount": 6000,
  "riderCost": 220000,
  "packagingCost": 12000,
  "storeCost": 39000,
  "deliveryFeeSubsidy": 5000,
  "onTimeOrders": 808,
  "deliveryMinutesTotal": 11050,
  "eligibleCustomers": 700,
  "repeatCustomers": 190,
  "assignedUsers": 750,
  "convertedUsers": 55,
  "netGmvSquares": 125000000,
  "userContributionSquares": 180000000
}
```

Money fields are aggregate rupee amounts. `storeCost` should include the allocated cost of scheduled store-nights, including store-nights with no deliveries. `netGmvSquares` and `userContributionSquares` are optional variance inputs used for experiment confidence intervals; include the corresponding sum of squared observations when available. Pre-launch balance rows can include `baselineUsers`, `baselineOrders`, `baselineActiveDays`, `baselineActiveDaysSquares`, and `baselineNewUsers`.

**Individual order CSV/JSON rows** need a `city` and either a `timestamp` or `weekStart`. Example CSV headers:

```csv
orderId,userId,city,storeId,timestamp,status,experimentGroup,gmv,discount,refundAmount,riderCost,packagingCost,storeCost,deliveryFeeSubsidy,onTime,deliveryMinutes
order-1001,user-88,Bengaluru,blr-central,2026-10-05T00:20:00+05:30,delivered,Treatment,420,20,0,85,12,24,35,true,8
```

ISO timestamps with a timezone (for example `Z` or `+05:30`) are converted to IST before the hour band is assigned. Time values without a timezone are treated as IST. Supported statuses include `delivered`, `refunded`, `cancelled`, `confirmed`, and `refund`. Refund amounts reduce net GMV without adding a delivered order. `userId`, `orderId`, store coordinates, service fields, and assignment fields are optional; supplying them improves repeat, experiment, map, and deduplication metrics. Duplicate individual order IDs retain the latest timestamped row.

## Deployment

The project is a standard Vite static site and can be deployed to Vercel without adding an API or login:

1. Push the repository to a Git provider account you control.
2. In Vercel, import that repository and select the Vite preset.
3. Use `npm run build` as the build command and `dist` as the output directory.
4. Deploy; Vercel will provide the public URL after the authenticated deployment completes.

OpenStreetMap tiles are used for the map and require no application API key. Follow the OpenStreetMap tile usage policy for production traffic.

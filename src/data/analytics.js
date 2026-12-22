const numericFields = [
  "sourceRows", "confirmedOrders", "deliveredOrders", "lateOrders",
  "cancelledOrders", "refundedOrders", "grossGmv", "discounts",
  "refundAmount", "riderCost", "packagingCost", "storeCost",
  "deliveryFeeSubsidy", "onTimeOrders", "deliveryMinutesTotal",
  "eligibleCustomers", "repeatCustomers", "assignedUsers",
  "convertedUsers", "baselineUsers", "baselineOrders",
  "baselineActiveDays", "baselineActiveDaysSquares", "baselineNewUsers", "netGmvSquares",
  "userContributionSquares",
];

const qualityFieldNames = [
  "duplicates", "cityVariants", "timestampConversions",
  "refundRows", "testOrders", "undelivered",
];

const number = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const currency = (value) => `₹${Math.abs(number(value)).toLocaleString("en-IN", { maximumFractionDigits: 2 })}${number(value) < 0 ? " loss" : ""}`;
const cleanLabel = (value) => String(value ?? "").trim();
const slug = (value) => cleanLabel(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function istDateParts(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parseTimestamp(value));
  return Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
}

function parseTimestamp(value) {
  const text = cleanLabel(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text}T12:00:00+05:30`);
  if (text && !timestampHasZone(text)) return new Date(`${text.replace(" ", "T")}+05:30`);
  return new Date(value);
}

function weekStartFromTimestamp(value) {
  const { year, month, day } = istDateParts(value);
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function bandFromTimestamp(value) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(parseTimestamp(value)));
  return hour < 4 ? "Night" : "Day";
}

function normalizeBand(value, timestamp) {
  const label = cleanLabel(value).toLowerCase();
  if (label.includes("night") || label.includes("00:00")) return "Night";
  if (label.includes("day") || label.includes("04:00")) return "Day";
  return timestamp ? bandFromTimestamp(timestamp) : "Day";
}

function normalizeGroup(value) {
  const label = cleanLabel(value).toLowerCase();
  if (label.includes("treatment") || label.includes("free")) return "Treatment";
  if (label.includes("control")) return "Control";
  return "Control";
}

function normalizeCity(value, knownCities) {
  const input = cleanLabel(value);
  const key = slug(input);
  const match = knownCities.find((city) => slug(city) === key);
  if (match) return match;
  const aliases = {
    bangalore: "Bengaluru",
    bengaluru: "Bengaluru",
    mumbai: "Mumbai",
    bombay: "Mumbai",
    delhi: "Delhi NCR",
    "new-delhi": "Delhi NCR",
    gurgaon: "Delhi NCR",
    gurugram: "Delhi NCR",
    hyderabad: "Hyderabad",
  };
  return aliases[key] || input;
}

function parseBoolean(value) {
  if (typeof value === "boolean") return value;
  return ["true", "1", "yes", "y", "on-time", "ontime"].includes(cleanLabel(value).toLowerCase());
}

function timestampHasZone(value) {
  return /(?:z|[+-]\d{2}:?\d{2})$/i.test(cleanLabel(value));
}

function normalizeOrderRow(input, dataset) {
  const row = { ...input };
  const cities = dataset.metadata.cities;
  const city = normalizeCity(row.city, cities);
  const store = dataset.stores.find((item) => item.id === row.storeId)
    || dataset.stores.find((item) => item.city === city);
  const timestamp = row.timestamp || row.createdAt || row.orderTime || "";
  const status = cleanLabel(row.status || "delivered").toLowerCase();
  const isAssignment = row.recordType === "assignment" || parseBoolean(row.assignedUser);
  const latitude = row.latitude ?? store?.latitude;
  const longitude = row.longitude ?? store?.longitude;
  const weekStart = cleanLabel(row.weekStart) || (timestamp ? weekStartFromTimestamp(timestamp) : "");
  const hourBand = normalizeBand(row.hourBand, timestamp);

  if (!city) throw new Error("Each row needs a city.");
  if (!weekStart) throw new Error("Each row needs a timestamp or weekStart.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) throw new Error(`Invalid weekStart: ${weekStart}`);

  if (row.recordType === "bucket") {
    const result = {
      ...row,
      city,
      weekStart,
      hourBand,
      experimentGroup: normalizeGroup(row.experimentGroup),
      storeId: cleanLabel(row.storeId) || store?.id || slug(city),
      zoneName: cleanLabel(row.zoneName) || store?.zone || "Delivery zone",
      latitude: latitude === undefined || latitude === null ? null : number(latitude),
      longitude: longitude === undefined || longitude === null ? null : number(longitude),
      qualityFlags: { ...(row.qualityFlags || {}) },
    };
    numericFields.forEach((field) => { result[field] = number(row[field]); });
    result.sourceRows ||= number(row.deliveredOrders);
    result.qualityFlags = Object.fromEntries(
      qualityFieldNames.map((field) => [field, number(result.qualityFlags[field])]),
    );
    return result;
  }

  if (!timestamp && row.recordType !== "assignment") {
    throw new Error("Individual order rows need a timestamp.");
  }

  const delivered = !isAssignment && (status === "delivered" || status === "refunded");
  const onTime = row.onTime === undefined
    ? Boolean(row.deliveredAt && row.promisedAt && new Date(row.deliveredAt) <= new Date(row.promisedAt))
    : parseBoolean(row.onTime);
  const refundAmount = Math.abs(number(row.refundAmount ?? row.refund ?? (number(row.gmv) < 0 ? row.gmv : 0)));
  const grossGmv = delivered ? number(row.grossGmv ?? row.gmv) : 0;
  const discounts = delivered ? number(row.discounts ?? row.discount) : 0;
  const riderCost = delivered ? number(row.riderCost) : 0;
  const packagingCost = delivered ? number(row.packagingCost) : 0;
  const storeCost = delivered ? number(row.storeCost) : 0;
  const deliveryFeeSubsidy = delivered ? number(row.deliveryFeeSubsidy) : 0;
  const confirmed = isAssignment || status === "refund" ? 0 : row.confirmedOrders === undefined ? Number(status !== "cancelled") : number(row.confirmedOrders);
  const isNegativeRefund = number(row.gmv) < 0 || status === "refund";
  const rawCity = cleanLabel(row.rawCity || row.city);
  const qualityFlags = {
    duplicates: Number(parseBoolean(row.isDuplicate)),
    cityVariants: Number(slug(rawCity) !== slug(city)),
    timestampConversions: Number(Boolean(timestamp && timestampHasZone(timestamp))),
    refundRows: Number(isNegativeRefund || refundAmount > 0),
    testOrders: Number(parseBoolean(row.isTestOrder)),
    undelivered: Number(status !== "delivered" && status !== "refunded" && !isAssignment),
  };
  const contribution = grossGmv - discounts - refundAmount - riderCost - packagingCost - storeCost - deliveryFeeSubsidy;

  return {
    recordType: isAssignment ? "assignment" : "order",
    orderId: cleanLabel(row.orderId || row.id),
    userId: cleanLabel(row.userId),
    rawCity,
    isDuplicate: parseBoolean(row.isDuplicate),
    isTestOrder: parseBoolean(row.isTestOrder),
    city,
    storeId: cleanLabel(row.storeId) || store?.id || slug(city),
    zoneName: cleanLabel(row.zoneName) || store?.zone || "Delivery zone",
    latitude: latitude === undefined || latitude === null ? null : number(latitude),
    longitude: longitude === undefined || longitude === null ? null : number(longitude),
    timestamp,
    weekStart,
    hourBand,
    experimentGroup: normalizeGroup(row.experimentGroup),
    status,
    sourceRows: 1,
    confirmedOrders: confirmed,
    deliveredOrders: Number(delivered),
    lateOrders: Number(delivered && !onTime),
    cancelledOrders: Number(status === "cancelled"),
    refundedOrders: Number(refundAmount > 0 || status === "refunded"),
    grossGmv,
    discounts,
    refundAmount,
    riderCost,
    packagingCost,
    storeCost,
    deliveryFeeSubsidy,
    onTimeOrders: Number(delivered && onTime),
    deliveryMinutesTotal: delivered ? number(row.deliveryMinutes) : 0,
    eligibleCustomers: 0,
    repeatCustomers: 0,
    assignedUsers: number(row.assignedUsers) || Number(isAssignment || parseBoolean(row.assignedUser)),
    convertedUsers: 0,
    baselineUsers: number(row.baselineUsers),
    baselineOrders: number(row.baselineOrders),
    baselineActiveDays: number(row.baselineActiveDays),
    baselineNewUsers: number(row.baselineNewUsers),
    netGmvSquares: delivered ? (grossGmv - discounts - refundAmount) ** 2 : 0,
    userContributionSquares: contribution ** 2,
    qualityFlags,
  };
}

function isExcluded(row) {
  return row.recordType !== "bucket"
    && (number(row.qualityFlags.duplicates) > 0 || number(row.qualityFlags.testOrders) > 0);
}

function normalizeRows(inputRows, dataset) {
  const rows = inputRows.map((row) => normalizeOrderRow(row, dataset));
  const latestByOrderId = new Map();
  rows.forEach((row, index) => {
    if (row.recordType === "bucket" || row.recordType === "assignment" || !row.orderId) return;
    const previousIndex = latestByOrderId.get(row.orderId);
    if (previousIndex === undefined) {
      latestByOrderId.set(row.orderId, index);
      return;
    }
    const previous = rows[previousIndex];
    const currentTime = Date.parse(row.timestamp) || 0;
    const previousTime = Date.parse(previous.timestamp) || 0;
    if (currentTime >= previousTime) {
      previous.qualityFlags.duplicates = Math.max(1, previous.qualityFlags.duplicates);
      latestByOrderId.set(row.orderId, index);
    } else {
      row.qualityFlags.duplicates = Math.max(1, row.qualityFlags.duplicates);
    }
  });
  return rows;
}

function sum(rows, field) {
  return rows.reduce((total, row) => total + number(row[field]), 0);
}

function summarize(rows) {
  const deliveredOrders = sum(rows, "deliveredOrders");
  const grossGmv = sum(rows, "grossGmv");
  const discounts = sum(rows, "discounts");
  const refundAmount = sum(rows, "refundAmount");
  const netGmv = grossGmv - discounts - refundAmount;
  const contribution = netGmv - sum(rows, "riderCost") - sum(rows, "packagingCost")
    - sum(rows, "storeCost") - sum(rows, "deliveryFeeSubsidy");
  const bucketRows = rows.filter((row) => row.recordType === "bucket");
  const rawCustomerOrders = new Map();
  rows.filter((row) => row.recordType !== "bucket" && row.userId && row.deliveredOrders).forEach((row) => {
    rawCustomerOrders.set(row.userId, (rawCustomerOrders.get(row.userId) || 0) + number(row.deliveredOrders));
  });
  const eligibleCustomers = sum(bucketRows, "eligibleCustomers")
    + rawCustomerOrders.size
    + sum(rows.filter((row) => row.recordType !== "bucket" && !row.userId), "eligibleCustomers");
  const repeatCustomers = sum(bucketRows, "repeatCustomers")
    + [...rawCustomerOrders.values()].filter((count) => count > 1).length
    + sum(rows.filter((row) => row.recordType !== "bucket" && !row.userId), "repeatCustomers");
  return {
    confirmedOrders: sum(rows, "confirmedOrders"),
    deliveredOrders,
    nightOrders: sum(rows.filter((row) => row.hourBand === "Night"), "deliveredOrders"),
    dayOrders: sum(rows.filter((row) => row.hourBand === "Day"), "deliveredOrders"),
    grossGmv,
    discounts,
    refundAmount,
    netGmv,
    riderCost: sum(rows, "riderCost"),
    packagingCost: sum(rows, "packagingCost"),
    storeCost: sum(rows, "storeCost"),
    deliveryFeeSubsidy: sum(rows, "deliveryFeeSubsidy"),
    contribution,
    aov: deliveredOrders ? netGmv / deliveredOrders : 0,
    contributionPerOrder: deliveredOrders ? contribution / deliveredOrders : 0,
    repeatRate: eligibleCustomers ? repeatCustomers / eligibleCustomers : 0,
    onTimeRate: deliveredOrders ? sum(rows, "onTimeOrders") / deliveredOrders : 0,
    refundRate: deliveredOrders ? sum(rows, "refundedOrders") / deliveredOrders : 0,
    averageDeliveryMinutes: deliveredOrders ? sum(rows, "deliveryMinutesTotal") / deliveredOrders : 0,
    lateOrders: sum(rows, "lateOrders"),
    cancelledOrders: sum(rows, "cancelledOrders"),
    refundedOrders: sum(rows, "refundedOrders"),
    eligibleCustomers,
    repeatCustomers,
  };
}

function matchesFilters(row, filters) {
  if (filters.city !== "All cities" && row.city !== filters.city) return false;
  if (filters.hour !== "All hours" && row.hourBand !== filters.hour) return false;
  if (filters.group !== "All groups" && row.experimentGroup !== filters.group) return false;
  return filters.weekStarts.has(row.weekStart);
}

function normalCdf(value) {
  const z = Math.abs(value);
  const t = 1 / (1 + 0.2316419 * z);
  const density = 0.3989422804014327 * Math.exp(-z * z / 2);
  const tail = density * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return value >= 0 ? 1 - tail : tail;
}

function pValue(z) {
  return Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(z || 0)))));
}

function proportionTest(firstCount, firstTotal, secondCount, secondTotal) {
  const firstRate = firstTotal ? firstCount / firstTotal : 0;
  const secondRate = secondTotal ? secondCount / secondTotal : 0;
  const standardError = Math.sqrt(
    (firstRate * (1 - firstRate)) / Math.max(1, firstTotal)
      + (secondRate * (1 - secondRate)) / Math.max(1, secondTotal),
  );
  const difference = firstRate - secondRate;
  return {
    firstRate,
    secondRate,
    difference,
    pValue: standardError ? pValue(difference / standardError) : 1,
    low: difference - 1.96 * standardError,
    high: difference + 1.96 * standardError,
  };
}

function meanTest(firstSum, firstSquares, firstCount, secondSum, secondSquares, secondCount) {
  const firstMean = firstCount ? firstSum / firstCount : 0;
  const secondMean = secondCount ? secondSum / secondCount : 0;
  const firstVariance = firstCount > 1 ? Math.max(0, firstSquares / firstCount - firstMean ** 2) : 0;
  const secondVariance = secondCount > 1 ? Math.max(0, secondSquares / secondCount - secondMean ** 2) : 0;
  const standardError = Math.sqrt(firstVariance / Math.max(1, firstCount) + secondVariance / Math.max(1, secondCount));
  const difference = firstMean - secondMean;
  return {
    firstMean,
    secondMean,
    difference,
    pValue: standardError ? pValue(difference / standardError) : 1,
    low: difference - 1.96 * standardError,
    high: difference + 1.96 * standardError,
  };
}

function frequencyTest(firstCount, firstUsers, secondCount, secondUsers) {
  const firstRate = firstUsers ? firstCount / firstUsers : 0;
  const secondRate = secondUsers ? secondCount / secondUsers : 0;
  const standardError = Math.sqrt(firstRate / Math.max(1, firstUsers) + secondRate / Math.max(1, secondUsers));
  const difference = firstRate - secondRate;
  return {
    firstRate,
    secondRate,
    difference,
    pValue: standardError ? pValue(difference / standardError) : 1,
    low: difference - 1.96 * standardError,
    high: difference + 1.96 * standardError,
  };
}

function experimentGroupSummary(rows, group) {
  const assignedRows = rows.filter((row) => row.experimentGroup === group
    && (row.recordType === "bucket" ? row.hourBand === "Night" : row.recordType === "assignment" || row.assignedUsers > 0));
  const orderRows = rows.filter((row) => row.experimentGroup === group && row.recordType !== "assignment");
  const nightRows = orderRows.filter((row) => row.hourBand === "Night");
  const dayRows = orderRows.filter((row) => row.hourBand === "Day");
  const night = summarize(nightRows);
  const day = summarize(dayRows);
  const rawAssigned = assignedRows.filter((row) => row.recordType !== "bucket");
  const rawAssignedIds = new Set(rawAssigned.filter((row) => row.userId).map((row) => row.userId));
  const rawAssignedWithoutIds = rawAssigned.filter((row) => !row.userId).length;
  const rawConvertedIds = new Set(nightRows
    .filter((row) => row.recordType !== "bucket" && row.userId && row.deliveredOrders)
    .map((row) => row.userId));
  const rawUserContribution = new Map();
  nightRows.filter((row) => row.recordType !== "bucket" && row.recordType !== "assignment" && row.userId)
    .forEach((row) => {
      const contribution = row.grossGmv - row.discounts - row.refundAmount - row.riderCost
        - row.packagingCost - row.storeCost - row.deliveryFeeSubsidy;
      rawUserContribution.set(row.userId, (rawUserContribution.get(row.userId) || 0) + contribution);
    });
  return {
    assignedUsers: sum(assignedRows.filter((row) => row.recordType === "bucket"), "assignedUsers")
      + rawAssignedIds.size + rawAssignedWithoutIds,
    convertedUsers: sum(assignedRows.filter((row) => row.recordType === "bucket"), "convertedUsers")
      + rawConvertedIds.size,
    nightOrders: night.deliveredOrders,
    nightGmv: night.netGmv,
    nightContribution: night.contribution,
    dayOrders: day.deliveredOrders,
    night,
    day,
    netGmvSquares: sum(nightRows, "netGmvSquares"),
    contributionSquares: sum(assignedRows.filter((row) => row.recordType === "bucket"), "userContributionSquares")
      + [...rawUserContribution.values()].reduce((total, value) => total + value ** 2, 0),
  };
}

function experimentReadout(rows, dataset, selectedWeeks, filters) {
  const postLaunchRows = rows.filter((row) => row.weekStart >= dataset.metadata.launchDate
    && selectedWeeks.has(row.weekStart)
    && (filters.city === "All cities" || row.city === filters.city));
  const treatment = experimentGroupSummary(postLaunchRows, "Treatment");
  const control = experimentGroupSummary(postLaunchRows, "Control");
  const allAssigned = treatment.assignedUsers + control.assignedUsers;
  const split = allAssigned ? treatment.assignedUsers / allAssigned : 0;
  const srmError = allAssigned ? Math.sqrt(0.25 / allAssigned) : 0;
  const srm = srmError ? pValue((split - 0.5) / srmError) : 1;
  const conversion = proportionTest(treatment.convertedUsers, treatment.assignedUsers, control.convertedUsers, control.assignedUsers);
  const frequency = frequencyTest(treatment.nightOrders, treatment.assignedUsers, control.nightOrders, control.assignedUsers);
  const aov = meanTest(
    treatment.nightGmv, treatment.netGmvSquares, treatment.nightOrders,
    control.nightGmv, control.netGmvSquares, control.nightOrders,
  );
  const contributionPerUser = meanTest(
    treatment.nightContribution, treatment.contributionSquares, treatment.assignedUsers,
    control.nightContribution, control.contributionSquares, control.assignedUsers,
  );
  const lift = (comparison, controlValue) => controlValue ? comparison.difference / controlValue : 0;
  const relativeCi = (comparison) => {
    if (!comparison.secondMean && !comparison.secondRate) return [0, 0];
    const denominator = comparison.secondRate ?? comparison.secondMean;
    return [comparison.low / denominator, comparison.high / denominator];
  };
  const metric = (name, first, second, comparison, firstRate, secondRate, isRelative = true) => {
    const interval = isRelative ? relativeCi(comparison) : [comparison.low, comparison.high];
    return {
      metric: name,
      treatment: first,
      control: second,
      lift: isRelative ? lift(comparison, secondRate) : comparison.difference,
      pValue: comparison.pValue,
      confidenceInterval: interval,
      significant: comparison.pValue < 0.05,
      treatmentRate: firstRate,
      controlRate: secondRate,
    };
  };
  const rowsOut = [
    metric("Night conversion rate", conversion.firstRate, conversion.secondRate, conversion, conversion.firstRate, conversion.secondRate),
    metric("Night orders / assigned user", frequency.firstRate, frequency.secondRate, frequency, frequency.firstRate, frequency.secondRate),
    metric("Average order value", treatment.night.aov, control.night.aov, aov, treatment.night.aov, control.night.aov),
    metric(
      "Contribution / assigned user",
      treatment.nightContribution / Math.max(1, treatment.assignedUsers),
      control.nightContribution / Math.max(1, control.assignedUsers),
      contributionPerUser,
      treatment.nightContribution / Math.max(1, treatment.assignedUsers),
      control.nightContribution / Math.max(1, control.assignedUsers),
      false,
    ),
  ];
  const noveltyWeeks = [...selectedWeeks].filter((week) => week >= dataset.metadata.launchDate).sort();
  const weeklyLift = noveltyWeeks.map((weekStart) => {
    const weekRows = postLaunchRows.filter((row) => row.weekStart === weekStart);
    const first = experimentGroupSummary(weekRows, "Treatment");
    const second = experimentGroupSummary(weekRows, "Control");
    const comparison = proportionTest(first.convertedUsers, first.assignedUsers, second.convertedUsers, second.assignedUsers);
    const relative = second.assignedUsers ? comparison.secondRate ? comparison.difference / comparison.secondRate : 0 : 0;
    const relativeLow = comparison.secondRate ? comparison.low / comparison.secondRate : 0;
    const relativeHigh = comparison.secondRate ? comparison.high / comparison.secondRate : 0;
    return {
      week: dataset.metadata.weeks.find((item) => item.start === weekStart)?.label || weekStart,
      weekStart,
      lift: relative * 100,
      low: relativeLow * 100,
      high: relativeHigh * 100,
    };
  });
  const baselineRows = rows.filter((row) => row.weekStart < dataset.metadata.launchDate
    && (filters.city === "All cities" || row.city === filters.city));
  const baselineFor = (group) => {
    const groupRows = baselineRows.filter((row) => row.experimentGroup === group);
    return {
      users: sum(groupRows, "baselineUsers"),
      orders: sum(groupRows, "baselineOrders"),
      activeDays: sum(groupRows, "baselineActiveDays"),
      activeDaysSquares: sum(groupRows, "baselineActiveDaysSquares"),
      newUsers: sum(groupRows, "baselineNewUsers"),
    };
  };
  const baselineTreatment = baselineFor("Treatment");
  const baselineControl = baselineFor("Control");
  const baselineOrderTest = frequencyTest(baselineTreatment.orders, baselineTreatment.users, baselineControl.orders, baselineControl.users);
  const baselineActiveDaysTest = meanTest(
    baselineTreatment.activeDays, baselineTreatment.activeDaysSquares, baselineTreatment.users,
    baselineControl.activeDays, baselineControl.activeDaysSquares, baselineControl.users,
  );
  const baselineNewUserTest = proportionTest(baselineTreatment.newUsers, baselineTreatment.users, baselineControl.newUsers, baselineControl.users);
  const baseline = [
    {
      metric: "Pre-launch orders / user",
      treatment: baselineTreatment.users ? baselineTreatment.orders / baselineTreatment.users : 0,
      control: baselineControl.users ? baselineControl.orders / baselineControl.users : 0,
      pValue: baselineActiveDaysTest.pValue,
    },
    {
      metric: "Pre-launch active days",
      treatment: baselineTreatment.users ? baselineTreatment.activeDays / baselineTreatment.users : 0,
      control: baselineControl.users ? baselineControl.activeDays / baselineControl.users : 0,
      pValue: baselineOrderTest.pValue,
    },
    {
      metric: "New users",
      treatment: baselineTreatment.users ? baselineTreatment.newUsers / baselineTreatment.users : 0,
      control: baselineControl.users ? baselineControl.newUsers / baselineControl.users : 0,
      pValue: baselineNewUserTest.pValue,
    },
  ];
  return {
    assignedUsers: allAssigned,
    treatmentUsers: treatment.assignedUsers,
    controlUsers: control.assignedUsers,
    treatmentShare: split,
    srmPValue: srm,
    baseline,
    results: rowsOut,
    weeklyLift,
    halo: {
      treatmentDayOrdersPerUser: treatment.dayOrders / Math.max(1, treatment.assignedUsers),
      controlDayOrdersPerUser: control.dayOrders / Math.max(1, control.assignedUsers),
      ...frequencyTest(treatment.dayOrders, treatment.assignedUsers, control.dayOrders, control.assignedUsers),
    },
  };
}

function weeklyForecast(weekly, allWeeks) {
  const history = weekly.filter((item) => item.hourBand === "Night").slice(-8);
  if (!history.length) return [];
  const count = history.length;
  const meanX = (count - 1) / 2;
  const meanY = history.reduce((total, item) => total + item.deliveredOrders, 0) / count;
  const denominator = history.reduce((total, _, index) => total + (index - meanX) ** 2, 0);
  const slope = denominator
    ? history.reduce((total, item, index) => total + (index - meanX) * (item.deliveredOrders - meanY), 0) / denominator
    : 0;
  const residuals = history.map((item, index) => item.deliveredOrders - (meanY + slope * (index - meanX)));
  const residualSd = Math.sqrt(residuals.reduce((total, value) => total + value ** 2, 0) / Math.max(1, count - 2));
  const last = history[history.length - 1];
  const lastWeekIndex = allWeeks.indexOf(last.weekStart);
  return Array.from({ length: 4 }, (_, index) => {
    const horizon = index + 1;
    const forecast = Math.max(0, Math.round(last.deliveredOrders + slope * horizon));
    const interval = 1.96 * residualSd * Math.sqrt(1 + horizon / count);
    const date = new Date(`${last.weekStart}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 7 * horizon);
    return {
      week: `Wk ${Math.max(0, lastWeekIndex) + horizon + 1}`,
      weekStart: date.toISOString().slice(0, 10),
      actual: null,
      forecast,
      low: Math.max(0, Math.round(forecast - interval)),
      high: Math.round(forecast + interval),
    };
  });
}

function qualitySummary(rows, dataset) {
  const qualityCounts = Object.fromEntries(qualityFieldNames.map((field) => [field, 0]));
  rows.forEach((row) => {
    const flags = row.qualityFlags || {};
    qualityFieldNames.forEach((field) => { qualityCounts[field] += number(flags[field]); });
  });
  const rawRows = sum(rows, "sourceRows");
  const cleanedRows = summarize(rows.filter((row) => !isExcluded(row))).deliveredOrders;
  return {
    rawRows,
    cleanedRows,
    removedRows: Math.max(0, rawRows - cleanedRows),
    issues: dataset.auditIssues.map((issue, index) => ({
      ...issue,
      rowsAffected: qualityCounts[qualityFieldNames[index]],
    })),
  };
}

function mapMarkers(rows, stores) {
  const additionalStores = [...new Set(rows.map((row) => row.storeId))]
    .filter((storeId) => !stores.some((store) => store.id === storeId))
    .map((storeId) => {
      const row = rows.find((item) => item.storeId === storeId);
      return {
        id: storeId,
        city: row.city,
        zone: row.zoneName,
        latitude: row.latitude,
        longitude: row.longitude,
      };
    });
  return [...stores, ...additionalStores].map((store) => {
    const storeRows = rows.filter((row) => row.storeId === store.id);
    const totals = summarize(storeRows);
    return {
      ...store,
      confirmedOrders: totals.confirmedOrders,
      deliveredOrders: totals.deliveredOrders,
      lateOrders: totals.lateOrders,
      cancelledOrders: totals.cancelledOrders,
      refundedOrders: totals.refundedOrders,
      onTimeRate: totals.onTimeRate,
      averageDeliveryMinutes: totals.averageDeliveryMinutes,
      contributionPerOrder: totals.contributionPerOrder,
      contribution: totals.contribution,
    };
  }).filter((marker) => marker.confirmedOrders || marker.deliveredOrders);
}

function decisionFor(model) {
  if (!model.night.deliveredOrders) return "FIX";
  if (model.night.contributionPerOrder >= 0) return "SCALE";
  if (model.night.onTimeRate < model.day.onTimeRate || model.worstCity?.night.contributionPerOrder < model.night.contributionPerOrder) return "TARGETED";
  return "STOP";
}

function questionAnswers(dataset, model, experiment) {
  const formatMoney = (value) => `₹${Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}${value < 0 ? " loss" : ""}`;
  const cityName = model.worstCity?.city || "No city data";
  const lift = experiment.results[0]?.lift ?? 0;
  const contributionDifference = experiment.results[3]?.lift ?? 0;
  const startLift = experiment.weeklyLift[0]?.lift ?? 0;
  const endLift = experiment.weeklyLift.at(-1)?.lift ?? 0;
  const haloLift = experiment.halo.controlRate ? experiment.halo.difference / experiment.halo.controlRate : 0;
  const decision = decisionFor(model);
  const hasNightData = model.night.deliveredOrders > 0;
  const answers = [
    hasNightData ? `${Math.round(model.night.deliveredOrders).toLocaleString("en-IN")} night orders (${(model.total.deliveredOrders ? model.night.deliveredOrders / model.total.deliveredOrders * 100 : 0).toFixed(1)}% of delivered orders).` : "No night deliveries in the selected period.",
    hasNightData ? `₹${(model.night.netGmv / 10000000).toFixed(2)} Cr net GMV in the selected window.` : "No night net GMV in the selected period.",
    hasNightData ? `${formatMoney(model.night.aov)} per delivered night order.` : "No night AOV is available for this period.",
    hasNightData ? `${model.night.contributionPerOrder >= 0 ? "Yes" : "No"}. Night contribution is ${formatMoney(model.night.contributionPerOrder)} per order.` : "No night orders are available to evaluate.",
    hasNightData ? `${cityName} has the lowest night contribution at ${formatMoney(model.worstCity?.night.contributionPerOrder || 0)} per order.` : "No city has night margin data in this period.",
    hasNightData ? `${(model.night.onTimeRate * 100).toFixed(1)}% at night vs. ${(model.day.onTimeRate * 100).toFixed(1)}% by day.` : "No night on-time comparison is available.",
    hasNightData ? `${(model.night.refundRate * 100).toFixed(1)}% at night vs. ${(model.day.refundRate * 100).toFixed(1)}% by day.` : "No night refund comparison is available.",
    experiment.assignedUsers ? `Free delivery changed night conversion by ${(lift * 100).toFixed(1)}% (p=${experiment.results[0]?.pValue.toFixed(3) ?? "n/a"}).` : "No post-launch assigned users match the selected period.",
    experiment.assignedUsers ? `Treatment contribution per assigned user differs by ${formatMoney(contributionDifference)} vs. control.` : "No treatment contribution comparison is available.",
    experiment.weeklyLift.length ? `Weekly conversion lift moved from ${startLift.toFixed(1)}% to ${endLift.toFixed(1)}%.` : "No post-launch weekly lift is available.",
    `Daytime order lift was ${(haloLift * 100).toFixed(1)}% (p=${experiment.halo.pValue.toFixed(3)}).`,
    `${decision}: prioritize ${cityName} operations and contribution-aware offers.`,
  ];
  return dataset.questions.map((question, index) => ({ ...question, answer: answers[index] || "No data available for the selected filters." }));
}

export function buildDashboardModel(inputRows, filters, dataset) {
  const rows = normalizeRows(inputRows, dataset);
  const weeks = [...new Set(rows.map((row) => row.weekStart))].sort();
  const selectedWeeks = new Set(weeks.filter((weekStart) => {
    if (filters.weekMode === "post") return weekStart >= dataset.metadata.launchDate;
    if (filters.weekMode === "pre") return weekStart < dataset.metadata.launchDate;
    if (filters.weekMode === "custom") return weekStart >= filters.dateFrom && weekStart <= filters.dateTo;
    return true;
  }));
  const activeRows = rows.filter((row) => !isExcluded(row) && matchesFilters(row, { ...filters, weekStarts: selectedWeeks }));
  const scopedRows = rows.filter((row) => !isExcluded(row)
    && (filters.city === "All cities" || row.city === filters.city)
    && selectedWeeks.has(row.weekStart)
    && (filters.group === "All groups" || row.experimentGroup === filters.group));
  const nightRows = scopedRows.filter((row) => row.hourBand === "Night");
  const dayRows = scopedRows.filter((row) => row.hourBand === "Day");
  const total = summarize(activeRows);
  const night = summarize(nightRows);
  const day = summarize(dayRows);
  const cities = [...new Set(rows.map((row) => row.city))].sort();
  const cityHours = cities.flatMap((city) => ["Night", "Day"].map((hourBand) => {
    const groupRows = activeRows.filter((row) => row.city === city && row.hourBand === hourBand);
    return { city, hourBand, ...summarize(groupRows) };
  })).filter((item) => (
    (item.deliveredOrders || filters.city === "All cities")
      && (filters.hour === "All hours" || item.hourBand === filters.hour)
  ));
  const weekly = [...selectedWeeks].sort().map((weekStart) => {
    const groupRows = activeRows.filter((row) => row.weekStart === weekStart);
    const totals = summarize(groupRows);
    const weekInfo = dataset.metadata.weeks.find((item) => item.start === weekStart);
    return { weekStart, label: weekInfo?.label || weekStart, ...totals };
  });
  const cityEconomics = cities.map((city) => {
    const cityRows = scopedRows.filter((row) => row.city === city);
    const cityNight = summarize(cityRows.filter((row) => row.hourBand === "Night"));
    const cityDay = summarize(cityRows.filter((row) => row.hourBand === "Day"));
    return { city, night: cityNight, day: cityDay };
  }).filter((item) => item.night.deliveredOrders || item.day.deliveredOrders);
  const worstCity = cityEconomics.slice().sort((first, second) => first.night.contributionPerOrder - second.night.contributionPerOrder)[0];
  const experiment = experimentReadout(rows.filter((row) => !isExcluded(row)), dataset, selectedWeeks, filters);
  const filteredMapRows = rows.filter((row) => !isExcluded(row) && matchesFilters(row, { ...filters, weekStarts: selectedWeeks }));
  const maps = mapMarkers(filteredMapRows, dataset.stores);
  const selectedForecast = [...selectedWeeks].sort().map((weekStart) => ({
    weekStart,
    hourBand: "Night",
    deliveredOrders: summarize(rows.filter((row) => !isExcluded(row)
      && row.hourBand === "Night"
      && row.weekStart === weekStart
      && (filters.city === "All cities" || row.city === filters.city)
      && (filters.group === "All groups" || row.experimentGroup === filters.group))).deliveredOrders,
  }));
  const model = {
    weeks,
    selectedWeeks: [...selectedWeeks].sort(),
    cities,
    total,
    night,
    day,
    cityHours,
    cityEconomics,
    worstCity,
    weekly,
    experiment,
    quality: qualitySummary(rows, dataset),
    mapMarkers: maps,
    forecast: weeklyForecast(selectedForecast, weeks),
  };
  model.questions = questionAnswers(dataset, model, experiment);
  const decision = decisionFor(model);
  model.memo = {
    decision,
    headline: decision === "SCALE"
      ? "Scale the night window with contribution discipline."
      : decision === "TARGETED"
        ? `Keep the night window. Fix ${model.worstCity?.city || "the weakest city"} first.`
        : decision === "FIX"
          ? "Resolve the data or operating gap before making a scale decision."
          : "Pause broad expansion and protect the contribution margin.",
    evidence: [
      `${Math.round(model.night.deliveredOrders).toLocaleString("en-IN")} night orders across the selected period, generating ₹${(model.night.netGmv / 10000000).toFixed(2)} Cr net GMV.`,
      `Night contribution is ₹${model.night.contributionPerOrder.toFixed(2)} per order; treatment conversion lift is ${(experiment.results[0]?.lift * 100 || 0).toFixed(1)}%.`,
      `${model.worstCity?.city || "No city"} has the lowest night margin (${currency(model.worstCity?.night.contributionPerOrder || 0)} / order) and ${(model.worstCity?.night.onTimeRate * 100 || 0).toFixed(1)}% on-time delivery.`,
    ],
    risks: [
      "Recheck the treatment effect as more weeks of randomized data arrive.",
      "Validate fixed store-night allocations and refund handling with Finance.",
      "Do not count an uncertain daytime halo as proven incremental value.",
    ],
    nextSteps: [
      "Test contribution-aware offers against a persistent randomized holdout.",
      `Prioritize rider coverage and refund drivers in ${model.worstCity?.city || "the weakest city"}.`,
      "Review city-by-hour contribution and on-time delivery every week.",
    ],
  };
  return model;
}

export function parseOrderFile(text, fileName, dataset) {
  const extension = fileName.toLowerCase().split(".").pop();
  let rows;
  if (extension === "json") {
    const parsed = JSON.parse(text);
    rows = Array.isArray(parsed) ? parsed : parsed.orders;
  } else if (extension === "csv") {
    rows = parseCsv(text);
  } else {
    throw new Error("Choose a .csv or .json file.");
  }
  if (!Array.isArray(rows) || !rows.length) throw new Error("The file must contain at least one order row.");
  return rows.map((row, index) => {
    try {
      return normalizeOrderRow(row, dataset);
    } catch (error) {
      throw new Error(`Row ${index + 1}: ${error.message}`);
    }
  });
}

function parseCsv(text) {
  const records = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) records.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(cell);
  if (row.some((value) => value.trim())) records.push(row);
  if (records.length < 2) throw new Error("CSV needs a header row and at least one data row.");
  const headers = records[0].map((header) => header.trim().replace(/^\uFEFF/, ""));
  return records.slice(1).map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

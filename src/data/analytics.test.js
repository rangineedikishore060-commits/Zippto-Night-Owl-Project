import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildDashboardModel, parseOrderFile } from "./analytics.js";

const dataset = JSON.parse(readFileSync(new URL("./zipptoData.json", import.meta.url), "utf8"));
const allFilters = {
  city: "All cities",
  hour: "All hours",
  group: "All groups",
  weekMode: "all",
  dateFrom: "",
  dateTo: "",
};

test("seed totals reconcile and margin includes every cost component", () => {
  const model = buildDashboardModel(dataset.orders, allFilters, dataset);
  assert.equal(model.total.deliveredOrders, 362840);
  assert.equal(model.night.deliveredOrders, 49260);
  assert.equal(model.day.deliveredOrders, 313580);
  assert.equal(model.quality.cleanedRows, model.total.deliveredOrders);
  assert.equal(model.quality.rawRows, 486212);

  const expectedContribution = model.night.grossGmv - model.night.discounts
    - model.night.refundAmount - model.night.riderCost - model.night.packagingCost
    - model.night.storeCost - model.night.deliveryFeeSubsidy;
  assert.ok(Math.abs(model.night.contribution - expectedContribution) < 0.001);
});

test("city, hour, group, and launch-week filters recalculate aggregates", () => {
  const all = buildDashboardModel(dataset.orders, allFilters, dataset);
  const postLaunch = buildDashboardModel(dataset.orders, { ...allFilters, weekMode: "post" }, dataset);
  const preLaunch = buildDashboardModel(dataset.orders, { ...allFilters, weekMode: "pre" }, dataset);
  const night = buildDashboardModel(dataset.orders, { ...allFilters, hour: "Night" }, dataset);
  const mumbai = buildDashboardModel(dataset.orders, { ...allFilters, city: "Mumbai" }, dataset);
  const treatment = buildDashboardModel(dataset.orders, { ...allFilters, group: "Treatment" }, dataset);
  const control = buildDashboardModel(dataset.orders, { ...allFilters, group: "Control" }, dataset);

  assert.equal(postLaunch.total.deliveredOrders, 200520);
  assert.equal(preLaunch.total.deliveredOrders, 162320);
  assert.equal(night.total.deliveredOrders, all.night.deliveredOrders);
  assert.equal(treatment.total.deliveredOrders + control.total.deliveredOrders, all.total.deliveredOrders);
  assert.equal(mumbai.cityEconomics.length, 1);
  assert.equal(mumbai.mapMarkers.length, 2);
  assert.ok(postLaunch.selectedWeeks.every((week) => week >= dataset.metadata.launchDate));
});

test("experiment readout, baseline checks, and map totals are derived from seed rows", () => {
  const model = buildDashboardModel(dataset.orders, allFilters, dataset);
  assert.equal(model.experiment.assignedUsers, 120036);
  assert.equal(model.experiment.results.length, 4);
  assert.equal(model.experiment.weeklyLift.length, 8);
  assert.ok(model.experiment.baseline.every((item) => item.pValue >= 0.05));
  assert.equal(model.mapMarkers.reduce((total, marker) => total + marker.deliveredOrders, 0), model.total.deliveredOrders);
  assert.equal(model.questions.length, 12);
  assert.ok(model.questions.every((item) => item.answer && item.query));
  assert.equal(model.forecast.length, 4);
});

test("uploaded timestamps convert to IST and appended orders update metrics and map", () => {
  const [row] = parseOrderFile(
    "orderId,userId,city,storeId,timestamp,status,experimentGroup,gmv,onTime,deliveryMinutes\n"
      + "qa-order,qa-user,Mumbai,mum-central,2026-10-10T18:30:00Z,delivered,Treatment,500,true,9",
    "qa.csv",
    dataset,
  );
  assert.equal(row.weekStart, "2026-10-05");
  assert.equal(row.hourBand, "Night");

  const before = buildDashboardModel(dataset.orders, allFilters, dataset);
  const after = buildDashboardModel([...dataset.orders, row], allFilters, dataset);
  assert.equal(after.night.deliveredOrders, before.night.deliveredOrders + 1);
  assert.equal(after.total.grossGmv, before.total.grossGmv + 500);
  assert.equal(
    after.mapMarkers.find((marker) => marker.id === "mum-central").deliveredOrders,
    before.mapMarkers.find((marker) => marker.id === "mum-central").deliveredOrders + 1,
  );
});

test("launch boundary belongs to the post-launch IST night window", () => {
  const [launchOrder, dayOrder] = parseOrderFile(
    "orderId,userId,city,timestamp,status,gmv,onTime\n"
      + "launch-order,launch-user,Bengaluru,2026-09-27T18:30:00Z,delivered,300,true\n"
      + "day-order,day-user,Bengaluru,2026-10-10T22:30:00Z,delivered,300,true",
    "boundary.csv",
    dataset,
  );
  assert.equal(launchOrder.weekStart, dataset.metadata.launchDate);
  assert.equal(launchOrder.hourBand, "Night");
  assert.equal(dayOrder.hourBand, "Day");
});

test("duplicate IDs keep the latest row and report the removed duplicate", () => {
  const duplicates = parseOrderFile(JSON.stringify([
    { orderId: "same-order", userId: "same-user", city: "Mumbai", timestamp: "2026-10-10T19:00:00Z", status: "delivered", gmv: 100, onTime: true },
    { orderId: "same-order", userId: "same-user", city: "Mumbai", timestamp: "2026-10-10T19:05:00Z", status: "delivered", gmv: 200, onTime: true },
  ]), "qa.json", dataset);
  const before = buildDashboardModel(dataset.orders, { ...allFilters, city: "Mumbai" }, dataset);
  const after = buildDashboardModel([...dataset.orders, ...duplicates], { ...allFilters, city: "Mumbai" }, dataset);

  assert.equal(after.total.deliveredOrders, before.total.deliveredOrders + 1);
  assert.equal(after.total.grossGmv, before.total.grossGmv + 200);
  assert.equal(after.quality.issues[0].rowsAffected, before.quality.issues[0].rowsAffected + 1);
});

test("invalid uploads fail with an actionable row error", () => {
  assert.throws(
    () => parseOrderFile('[{"timestamp":"2026-10-10T12:00:00Z"}]', "bad.json", dataset),
    /Row 1: Each row needs a city/,
  );
  assert.throws(() => parseOrderFile("data", "orders.xlsx", dataset), /Choose a \.csv or \.json file/);
});

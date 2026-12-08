"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../assets/fabric.js");

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);

// Worked example used in the README: 150 cm usable width, 6.00 m marker holding 4 garments at 80 %.
const BASE = Object.freeze({
  source: "marker", widthCm: 150, markerLengthM: 6, garmentsPerMarker: 4, efficiencyPct: 80,
  endAllowanceCm: 4, shrinkPct: 0, wastagePct: 0, orderQty: 1000
});
const run = (over) => F.compute(Object.assign({}, BASE, over));

test("parseDecimal is exact and strict", () => {
  assert.equal(F.parseDecimal("180", 2), 18000);
  assert.equal(F.parseDecimal("180.5", 2), 18050);
  assert.equal(F.parseDecimal("1,234.56", 2), 123456);
  assert.equal(F.parseDecimal(".5", 2), 50);
  assert.equal(F.parseDecimal("0.07", 2), 7);
  assert.ok(Number.isNaN(F.parseDecimal("1.234", 2)));
  assert.ok(Number.isNaN(F.parseDecimal("-1", 2)));
  assert.ok(Number.isNaN(F.parseDecimal("", 2)));
  assert.ok(Number.isNaN(F.parseDecimal("abc", 2)));
});

test("integer money helpers round half up", () => {
  assert.equal(F.divRound(5, 2), 3);
  assert.equal(F.divRound(4, 3), 1);
  assert.equal(F.divRound(0, 7), 0);
  assert.equal(F.priceOf(1510, 18000), 27180000);
  assert.equal(F.priceOf(1.51, 18000), 27180);
  assert.equal(F.priceOf(0.333, 100), 33); // 0.333 m at 1.00/m = 33.3 paise -> 33
  assert.equal(F.taxOf(27180000, 500), 1359000);
  assert.equal(F.taxOf(1, 5000), 1); // half rounds up
});

test("marker mode: consumption, implied pattern area and order total", () => {
  const r = run();
  assert.equal(r.ok, true);
  near(r.patternAreaM2, 1.8);
  near(r.plyLengthM, 6.04);
  near(r.perGarmentNetM, 1.51);
  near(r.perGarmentM, 1.51);
  near(r.perDozenM, 18.12);
  assert.equal(r.plies, 250);
  assert.equal(r.cutQty, 1000);
  assert.equal(r.extraGarments, 0);
  near(r.totalM, 1510, 1e-9);
  near(r.totalYd, 1510 / 0.9144);
  assert.equal(r.cost, null);
  assert.equal(r.perGarmentKg, null);
});

test("area mode reproduces the same marker from pattern area and efficiency", () => {
  const r = run({ source: "area", markerLengthM: undefined, patternAreaM2: 1.8 });
  assert.equal(r.ok, true);
  near(r.markerLengthM, 6);
  near(r.totalM, 1510, 1e-9);
});

test("panel blocks with seam allowance give pattern area", () => {
  const panels = [
    { name: "Front", lengthCm: 72, widthCm: 52, count: 1 },
    { name: "Back", lengthCm: 72, widthCm: 52, count: 1 },
    { name: "Sleeve", lengthCm: 22, widthCm: 40, count: 2 }
  ];
  const pa = F.panelArea(panels, 1);
  assert.deepEqual(pa.errors, []);
  near(pa.areaM2, 1.0008); // (74x54)x2 + (24x42)x2 = 10008 cm²
  const r = run({ source: "panels", panels, seamCm: 1, garmentsPerMarker: 1, efficiencyPct: 80 });
  assert.equal(r.ok, true);
  near(r.markerLengthM, 1.0008 / (1.5 * 0.8));
  assert.ok(r.warnings.some((w) => /rectangles/.test(w)));
  assert.match(F.panelArea([{ name: "Collar", lengthCm: 0, widthCm: 5, count: 1 }]).errors[0], /Collar/);
  assert.match(F.panelArea([{ lengthCm: 10, widthCm: 5, count: 1.5 }]).errors[0], /whole number/);
  assert.match(F.panelArea([]).errors[0], /at least one panel/);
});

test("shrinkage grosses up by division, wastage by multiplication", () => {
  const r = run({ shrinkPct: 3, wastagePct: 2 });
  near(r.grossFactor, 1.02 / 0.97);
  near(r.perGarmentNetM, 1.51);
  near(r.perGarmentM, 1.51 * 1.02 / 0.97);
  near(r.totalM, 1510 * 1.02 / 0.97, 1e-9);
});

test("lay rounds plies up and reports the extra garments cut", () => {
  const r = run({ orderQty: 1001 });
  assert.equal(r.plies, 251);
  assert.equal(r.cutQty, 1004);
  assert.equal(r.extraGarments, 3);
  near(r.totalM, 251 * 6.04, 1e-9);
  assert.ok(r.warnings.some((w) => /1004 garments/.test(w)));
});

test("weight from GSM and usable width", () => {
  const r = run({ gsm: 180 });
  near(r.perGarmentKg, 1.51 * 1.5 * 0.18);
  near(r.perDozenKg, 12 * 1.51 * 0.27);
  near(r.totalKg, 1510 * 0.27, 1e-9);
});

test("cost per metre with GST, with and without input tax credit", () => {
  const noItc = run({ priceMinor: 18000, priceUnit: "m", taxBp: 500, itc: false }).cost;
  assert.equal(noItc.perGarmentMinor, 27180);
  assert.equal(noItc.perGarmentTaxMinor, 1359);
  assert.equal(noItc.perGarmentCostMinor, 28539);
  assert.equal(noItc.perDozenCostMinor, 326160 + 16308);
  assert.equal(noItc.orderBaseMinor, 27180000);
  assert.equal(noItc.orderTaxMinor, 1359000);
  assert.equal(noItc.orderInvoiceMinor, 28539000);
  assert.equal(noItc.orderCostMinor, 28539000);
  const itc = run({ priceMinor: 18000, priceUnit: "m", taxBp: 500, itc: true }).cost;
  assert.equal(itc.perGarmentCostMinor, 27180);
  assert.equal(itc.orderInvoiceMinor, 28539000); // still pay it to the supplier
  assert.equal(itc.orderCostMinor, 27180000); // but it is not a garment cost
});

test("cost per kg needs GSM", () => {
  const bad = run({ priceMinor: 45000, priceUnit: "kg" });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => /GSM/.test(e)));
  const r = run({ priceMinor: 45000, priceUnit: "kg", gsm: 180, taxBp: 0 });
  // 1510 m x 0.27 kg/m = 407.7 kg x 450.00
  assert.equal(r.cost.orderBaseMinor, 18346500);
  assert.equal(r.cost.perGarmentMinor, F.priceOf(1.51 * 0.27, 45000));
});

test("efficiency sensitivity: +/-1 and +/-2 points at constant pattern area", () => {
  const r = run({ priceMinor: 18000, taxBp: 500, itc: true });
  const s = r.sensitivity;
  assert.deepEqual(s.map((x) => x.deltaPts), [-2, -1, 0, 1, 2]);
  assert.equal(s[2].diffM, 0);
  assert.equal(s[2].diffCostMinor, 0);
  // At 82 % the marker for the same 7.2 m² of pattern is 7.2 / (1.5 x 0.82) m
  const l82 = 7.2 / (1.5 * 0.82);
  near(s[4].markerLengthM, l82);
  near(s[4].totalM, 250 * (l82 + 0.04), 1e-9);
  assert.ok(s[4].diffM < 0 && s[0].diffM > 0);
  assert.ok(s[3].diffCostMinor < 0 && s[1].diffCostMinor > 0);
  assert.equal(s[4].diffCostMinor, F.priceOf(s[4].totalM, 18000) - 27180000);
  // Losing a point costs more than gaining one saves (1/E is convex).
  assert.ok(Math.abs(s[1].diffM) > Math.abs(s[3].diffM));
});

test("sensitivity rows past 100 % are marked impossible", () => {
  const r = run({ efficiencyPct: 99.5 });
  assert.equal(r.sensitivity[3].possible, false);
  assert.equal(r.sensitivity[4].possible, false);
  assert.equal(r.sensitivity[1].possible, true);
  assert.ok(r.warnings.some((w) => /unusually high/.test(w)));
});

test("validation rejects bad inputs without throwing", () => {
  const cases = [
    [{ widthCm: 0 }, /width/],
    [{ garmentsPerMarker: 2.5 }, /Garments per marker/],
    [{ efficiencyPct: 0 }, /efficiency/],
    [{ efficiencyPct: 101 }, /efficiency/],
    [{ markerLengthM: NaN }, /Marker length/],
    [{ shrinkPct: 50 }, /Shrinkage/],
    [{ wastagePct: -1 }, /Wastage/],
    [{ orderQty: 0 }, /Order quantity/],
    [{ gsm: 0 }, /GSM/],
    [{ priceMinor: 1.5 }, /price/],
    [{ priceMinor: 100, taxBp: 10001 }, /Tax rate/],
    [{ source: "guess" }, /Unknown consumption source/],
    [{ source: "area", patternAreaM2: 0 }, /Pattern area/]
  ];
  for (const [over, re] of cases) {
    const r = run(over);
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.ok(r.errors.some((e) => re.test(e)), `${JSON.stringify(over)} -> ${r.errors}`);
  }
});

test("low efficiency warns", () => {
  assert.ok(run({ efficiencyPct: 55 }).warnings.some((w) => /below 60/.test(w)));
  assert.deepEqual(run().warnings, []);
});

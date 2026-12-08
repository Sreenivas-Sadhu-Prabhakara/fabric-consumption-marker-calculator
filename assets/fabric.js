/* Fabric consumption & marker calculator — pure arithmetic. No DOM, no network.
   Loaded as a browser global (window.Fabric) and as a CommonJS module for node --test.

   Model: a marker of length L holds n garments across a usable fabric width W. Marker efficiency
   E = (pattern area of the n garments) / (L x W). Every lay ply costs L plus an end allowance; the
   fabric bought is grossed up for shrinkage and a wastage allowance. Money is integer minor units
   (paise / centavos); fabric quantities are rounded to 0.001 m or 0.001 kg before pricing. */
(function (root) {
  "use strict";

  var CM_PER_IN = 2.54;
  var M_PER_YD = 0.9144; // international yard, exact
  var SENSITIVITY_STEPS = [-2, -1, 1, 2]; // efficiency points either side of the current marker

  function isPos(x) { return typeof x === "number" && isFinite(x) && x > 0; }
  function isNonNeg(x) { return typeof x === "number" && isFinite(x) && x >= 0; }
  function isWhole(x) { return isPos(x) && Math.floor(x) === x; }

  /* "125.5" -> 12550 at scale 2. Exact (string-based, no float multiply). NaN when the text is not
     a plain non-negative decimal with at most `scale` fraction digits. Commas are ignored. */
  function parseDecimal(str, scale) {
    var s = String(str == null ? "" : str).trim().replace(/,/g, "");
    var m = /^(\d*)(?:\.(\d*))?$/.exec(s);
    if (!m || (m[1] === "" && !m[2])) return NaN;
    var frac = m[2] || "";
    if (frac.length > scale) return NaN;
    while (frac.length < scale) frac += "0";
    return parseInt((m[1] || "0") + frac, 10);
  }

  /* n / d rounded half up, exact for non-negative safe integers. */
  function divRound(n, d) {
    var q = Math.floor(n / d);
    if ((n - q * d) * 2 >= d) q += 1;
    return q;
  }

  /* Price `units` (metres or kg) at `priceMinor` per unit: units are rounded to thousandths first so
     the multiply is integer-only. */
  function priceOf(units, priceMinor) {
    var milli = Math.round(units * 1000);
    return divRound(milli * priceMinor, 1000);
  }

  function taxOf(baseMinor, taxBp) { return divRound(baseMinor * taxBp, 10000); }

  /* Pattern area of one garment from rectangular panel blocks, in m². Each panel is
     { lengthCm, widthCm, count }; `seamCm` is added to every edge (so 2 x seam per dimension). */
  function panelArea(panels, seamCm) {
    var s = seamCm || 0;
    var errors = [];
    var cm2 = 0;
    (panels || []).forEach(function (p, i) {
      var label = p.name ? "“" + p.name + "”" : "Panel " + (i + 1);
      if (!isPos(p.lengthCm) || !isPos(p.widthCm)) { errors.push(label + ": length and width must be more than 0"); return; }
      if (!isWhole(p.count)) { errors.push(label + ": pieces per garment must be a whole number of 1 or more"); return; }
      cm2 += (p.lengthCm + 2 * s) * (p.widthCm + 2 * s) * p.count;
    });
    if (!errors.length && cm2 === 0) errors.push("Add at least one panel");
    return { areaM2: cm2 / 10000, errors: errors };
  }

  function validate(i) {
    var e = [];
    if (["marker", "area", "panels"].indexOf(i.source) < 0) e.push("Unknown consumption source: " + i.source);
    if (!isPos(i.widthCm)) e.push("Usable fabric width must be more than 0");
    if (!isWhole(i.garmentsPerMarker)) e.push("Garments per marker must be a whole number of 1 or more");
    if (!(isPos(i.efficiencyPct) && i.efficiencyPct <= 100)) e.push("Marker efficiency must be more than 0 and at most 100 %");
    if (i.source === "marker" && !isPos(i.markerLengthM)) e.push("Marker length must be more than 0");
    if (i.source === "area" && !isPos(i.patternAreaM2)) e.push("Pattern area per garment must be more than 0");
    if (i.source === "panels" && !isNonNeg(i.seamCm)) e.push("Seam allowance must be 0 or more");
    if (!isNonNeg(i.endAllowanceCm)) e.push("End allowance must be 0 or more");
    if (!(isNonNeg(i.shrinkPct) && i.shrinkPct < 50)) e.push("Shrinkage must be at least 0 and under 50 %");
    if (!(isNonNeg(i.wastagePct) && i.wastagePct <= 100)) e.push("Wastage allowance must be between 0 and 100 %");
    if (!isWhole(i.orderQty)) e.push("Order quantity must be a whole number of 1 or more");
    if (i.gsm != null && !isPos(i.gsm)) e.push("GSM must be more than 0, or left blank");
    if (i.priceMinor != null) {
      if (!(Number.isInteger(i.priceMinor) && i.priceMinor >= 0)) e.push("Fabric price must be an amount with up to 2 decimals");
      if (i.priceUnit !== "m" && i.priceUnit !== "kg") e.push("Price unit must be per metre or per kg");
      if (i.priceUnit === "kg" && i.gsm == null) e.push("Pricing per kg needs the fabric GSM");
    }
    if (i.taxBp != null && !(Number.isInteger(i.taxBp) && i.taxBp >= 0 && i.taxBp <= 10000)) e.push("Tax rate must be between 0 and 100 % with up to 2 decimals");
    return e;
  }

  /* Everything that follows from one marker length. Shared by the main result and the sensitivity
     rows so both use exactly the same arithmetic. */
  function lay(i, markerLengthM, plies) {
    var n = i.garmentsPerMarker;
    var widthM = i.widthCm / 100;
    var gross = (1 + i.wastagePct / 100) / (1 - i.shrinkPct / 100);
    var plyLengthM = markerLengthM + i.endAllowanceCm / 100;
    var perGarmentNetM = plyLengthM / n;
    var perGarmentM = perGarmentNetM * gross;
    var totalM = plies * plyLengthM * gross;
    var r = {
      markerLengthM: markerLengthM,
      plyLengthM: plyLengthM,
      perGarmentNetM: perGarmentNetM,
      perGarmentM: perGarmentM,
      perDozenM: perGarmentM * 12,
      totalM: totalM,
      perGarmentKg: null, perDozenKg: null, totalKg: null,
      cost: null
    };
    if (i.gsm != null) {
      var kgPerM = widthM * i.gsm / 1000;
      r.perGarmentKg = perGarmentM * kgPerM;
      r.perDozenKg = r.perGarmentKg * 12;
      r.totalKg = totalM * kgPerM;
    }
    if (i.priceMinor != null) {
      var unitPer = i.priceUnit === "kg" ? r.perGarmentKg : perGarmentM;
      var unitTot = i.priceUnit === "kg" ? r.totalKg : totalM;
      var taxBp = i.taxBp || 0;
      var perGarment = priceOf(unitPer, i.priceMinor);
      var base = priceOf(unitTot, i.priceMinor);
      var tax = taxOf(base, taxBp);
      var perGarmentTax = taxOf(perGarment, taxBp);
      var perDozen = priceOf(12 * unitPer, i.priceMinor);
      r.cost = {
        perGarmentMinor: perGarment,
        perGarmentTaxMinor: perGarmentTax,
        // With input tax credit the tax is recovered, so it is not a cost of the garment.
        perGarmentCostMinor: i.itc ? perGarment : perGarment + perGarmentTax,
        perDozenCostMinor: i.itc ? perDozen : perDozen + taxOf(perDozen, taxBp),
        orderBaseMinor: base,
        orderTaxMinor: tax,
        orderInvoiceMinor: base + tax,
        orderCostMinor: i.itc ? base : base + tax
      };
    }
    return r;
  }

  /* Main entry. Returns { ok:false, errors } or { ok:true, ... }. See validate() for the input shape. */
  function compute(input) {
    var i = Object.assign({ seamCm: 0, endAllowanceCm: 0, shrinkPct: 0, wastagePct: 0, gsm: null, priceMinor: null, priceUnit: "m", taxBp: 0, itc: false }, input);
    var errors = validate(i);
    var areaM2 = i.patternAreaM2;
    if (i.source === "panels" && !errors.length) {
      var pa = panelArea(i.panels, i.seamCm);
      errors = errors.concat(pa.errors);
      areaM2 = pa.areaM2;
    }
    if (errors.length) return { ok: false, errors: errors };

    var n = i.garmentsPerMarker;
    var widthM = i.widthCm / 100;
    var eff = i.efficiencyPct / 100;
    var markerLengthM;
    if (i.source === "marker") {
      markerLengthM = i.markerLengthM;
      areaM2 = eff * markerLengthM * widthM / n; // pattern area implied by the CAD marker report
    } else {
      markerLengthM = n * areaM2 / (widthM * eff);
    }

    var plies = Math.ceil(i.orderQty / n);
    var cutQty = plies * n;
    var main = lay(i, markerLengthM, plies);

    // Same garments, same pattern area: only the marker length moves with efficiency.
    var sensitivity = [];
    [SENSITIVITY_STEPS[0], SENSITIVITY_STEPS[1], 0, SENSITIVITY_STEPS[2], SENSITIVITY_STEPS[3]].forEach(function (d) {
      var e2 = i.efficiencyPct + d;
      if (!(e2 > 0 && e2 <= 100)) { sensitivity.push({ deltaPts: d, efficiencyPct: e2, possible: false }); return; }
      var l = d === 0 ? main : lay(i, n * areaM2 / (widthM * e2 / 100), plies);
      var row = {
        deltaPts: d, efficiencyPct: e2, possible: true,
        markerLengthM: l.markerLengthM, perGarmentM: l.perGarmentM, totalM: l.totalM,
        totalKg: l.totalKg, diffM: l.totalM - main.totalM,
        diffKg: l.totalKg == null ? null : l.totalKg - main.totalKg,
        orderCostMinor: l.cost ? l.cost.orderCostMinor : null,
        diffCostMinor: l.cost ? l.cost.orderCostMinor - main.cost.orderCostMinor : null,
        perGarmentCostMinor: l.cost ? l.cost.perGarmentCostMinor : null
      };
      sensitivity.push(row);
    });

    var warnings = [];
    if (i.efficiencyPct < 60) warnings.push("Marker efficiency below 60 % is low for garment markers — check the figure, or re-plan the marker before quoting.");
    if (i.efficiencyPct > 95) warnings.push("Marker efficiency above 95 % is unusually high — check the CAD report and that the width is the usable (cuttable) width.");
    if (cutQty > i.orderQty) warnings.push("The lay cuts " + cutQty + " garments for an order of " + i.orderQty + " (" + plies + " plies × " + n + " per marker). The fabric total covers the full lay; change the marker ratio or cut the remainder on a shorter marker to save " + (cutQty - i.orderQty) + " garments' fabric.");
    if (i.source === "panels") warnings.push("Panel blocks are rectangles, so they overstate the true pattern area; the efficiency you enter should be calibrated against a real marker for the same style.");

    return {
      ok: true,
      patternAreaM2: areaM2,
      markerLengthM: markerLengthM,
      plyLengthM: main.plyLengthM,
      plies: plies,
      cutQty: cutQty,
      extraGarments: cutQty - i.orderQty,
      grossFactor: (1 + i.wastagePct / 100) / (1 - i.shrinkPct / 100),
      perGarmentNetM: main.perGarmentNetM,
      perGarmentM: main.perGarmentM,
      perDozenM: main.perDozenM,
      totalM: main.totalM,
      totalYd: main.totalM / M_PER_YD,
      perGarmentKg: main.perGarmentKg,
      perDozenKg: main.perDozenKg,
      totalKg: main.totalKg,
      cost: main.cost,
      sensitivity: sensitivity,
      warnings: warnings
    };
  }

  var api = {
    CM_PER_IN: CM_PER_IN, M_PER_YD: M_PER_YD, SENSITIVITY_STEPS: SENSITIVITY_STEPS,
    parseDecimal: parseDecimal, divRound: divRound, priceOf: priceOf, taxOf: taxOf,
    panelArea: panelArea, compute: compute
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Fabric = api;
})(typeof self !== "undefined" ? self : this);

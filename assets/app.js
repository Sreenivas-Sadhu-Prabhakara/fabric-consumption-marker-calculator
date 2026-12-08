/* Fabric consumption & marker calculator — DOM wiring. All arithmetic lives in fabric.js. No network. */
(function () {
  "use strict";
  var F = window.Fabric;
  var $ = function (id) { return document.getElementById(id); };

  // Example: knit T-shirt style, 150 cm usable width, a 6.00 m CAD marker holding 4 garments at 80 %.
  var DEFAULTS = {
    widthCm: "150", garmentsPerMarker: "4", markerLength: "6", patternAreaM2: "1.8", efficiencyPct: "80",
    seam: "1", endAllowance: "4", orderQty: "1000", shrinkPct: "3", wastagePct: "2", gsm: "180", price: "180"
  };
  var PANELS = [["Front", "72", "52", "1"], ["Back", "72", "52", "1"], ["Sleeve", "22", "40", "2"], ["Neck rib", "48", "5", "1"]];
  // Starting values only; the label says "check current rules" and the user overwrites them.
  var CUR = {
    INR: { sym: "₹", tax: "GST", taxPct: "5", locale: "en-IN",
      fmt: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }),
      hint: "India: the GST rate on fabric depends on its HSN classification — use the rate on your supplier's tax invoice. Input tax credit is available only to a registered buyer using the fabric in taxable supplies." },
    PHP: { sym: "₱", tax: "VAT", taxPct: "12", locale: "en-PH",
      fmt: new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }),
      hint: "Philippines: VAT applies when your supplier is VAT-registered — set 0 if the invoice shows none. Tick input tax credit only if you are VAT-registered and can credit it." }
  };
  var SRC_HINT = {
    marker: "Marker length and efficiency from a CAD marker report, or a hand marker you measured.",
    area: "Pattern area per garment (all pieces, one garment) from your pattern software, and the efficiency you expect.",
    panels: "Each panel as a length × width block. Blocks are bigger than curved pieces, so treat the result as conservative."
  };
  var state = { cur: "INR", wunit: "cm", lunit: "m", src: "marker" };
  var WIDTH_IDS = ["widthCm", "seam", "endAllowance"];
  var TEXT_IDS = Object.keys(DEFAULTS);

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  // Empty input -> NaN so validation reports it rather than treating it as 0.
  function numOf(v) { v = String(v).trim(); return v === "" ? NaN : Number(v); }
  function num(id) { return numOf($(id).value); }
  function f(x, d) { return Number(x).toLocaleString(CUR[state.cur].locale, { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function money(minor) { return minor == null ? "—" : CUR[state.cur].fmt.format(minor / 100); }
  function signedMoney(minor) { return (minor > 0 ? "+" : minor < 0 ? "−" : "") + CUR[state.cur].fmt.format(Math.abs(minor) / 100); }
  function wToCm(v) { return state.wunit === "in" ? v * F.CM_PER_IN : v; }
  function lToM(v) { return state.lunit === "yd" ? v * F.M_PER_YD : v; }
  function len(m, d) { return state.lunit === "yd" ? f(m / F.M_PER_YD, d == null ? 3 : d) + " yd" : f(m, d == null ? 3 : d) + " m"; }
  function signedLen(m) { return (m > 0 ? "+" : m < 0 ? "−" : "") + len(Math.abs(m), 2); }
  function kg(x) { return x == null ? "—" : f(x, 3) + " kg"; }

  // ---- panel table -------------------------------------------------------------------------
  function addPanel(vals) {
    vals = vals || ["", "", "", "1"];
    var tr = el("tr");
    var labels = ["Panel name", "Length", "Width", "Pieces per garment"];
    vals.forEach(function (v, k) {
      var td = el("td");
      var inp = el("input");
      inp.type = k === 0 ? "text" : "number";
      if (k > 0) { inp.min = "0"; inp.step = k === 3 ? "1" : "any"; inp.inputMode = k === 3 ? "numeric" : "decimal"; }
      inp.value = v;
      inp.setAttribute("aria-label", labels[k]);
      inp.addEventListener("input", render);
      td.appendChild(inp);
      tr.appendChild(td);
    });
    var td = el("td");
    var rm = el("button", "rm", "×");
    rm.type = "button";
    rm.setAttribute("aria-label", "Remove panel");
    rm.addEventListener("click", function () { tr.parentNode.removeChild(tr); render(); });
    td.appendChild(rm);
    tr.appendChild(td);
    $("panel-rows").appendChild(tr);
  }
  function panelRows() { return Array.prototype.slice.call($("panel-rows").querySelectorAll("tr")); }
  function readPanels() {
    return panelRows().map(function (tr) {
      return Array.prototype.map.call(tr.querySelectorAll("input"), function (i) { return i.value.trim(); });
    }).filter(function (v) { return v[0] || v[1] || v[2]; }) // a completely blank row is ignored, not reported
      .map(function (v) {
        return { name: v[0], lengthCm: wToCm(numOf(v[1])), widthCm: wToCm(numOf(v[2])), count: numOf(v[3]) };
      });
  }

  // ---- inputs -> result --------------------------------------------------------------------
  function inputs(errs) {
    var priceTxt = $("price").value.trim();
    var priceMinor = null;
    if (priceTxt !== "") {
      priceMinor = F.parseDecimal(priceTxt, 2);
      if (Number.isNaN(priceMinor)) { errs.push("Price must be an amount with up to 2 decimals"); priceMinor = null; }
    }
    var taxBp = F.parseDecimal($("taxPct").value, 2);
    if (Number.isNaN(taxBp)) { errs.push(CUR[state.cur].tax + " % must be a number with up to 2 decimals"); taxBp = 0; }
    var gsm = $("gsm").value.trim() === "" ? null : num("gsm");
    return {
      source: state.src,
      widthCm: wToCm(num("widthCm")),
      garmentsPerMarker: num("garmentsPerMarker"),
      markerLengthM: lToM(num("markerLength")),
      patternAreaM2: num("patternAreaM2"),
      efficiencyPct: num("efficiencyPct"),
      panels: readPanels(),
      seamCm: wToCm(num("seam")),
      endAllowanceCm: wToCm(num("endAllowance")),
      shrinkPct: num("shrinkPct"),
      wastagePct: num("wastagePct"),
      orderQty: num("orderQty"),
      gsm: gsm,
      priceMinor: priceMinor,
      priceUnit: $("priceUnit").value,
      taxBp: taxBp,
      itc: $("itc").checked
    };
  }

  var OUT = ["r-main", "r-sub", "r-area", "r-n", "r-marker", "r-ply", "r-net", "r-gross", "r-per", "r-dozen", "r-kg",
    "r-plies", "r-cut", "r-total", "r-total-kg", "c-per", "c-dozen", "c-base", "c-tax", "c-invoice", "c-cost"];
  function blank() {
    OUT.forEach(function (id) { $(id).textContent = "—"; });
    clear($("sens"));
    clear($("warnings"));
  }
  function showErrors(list) {
    var box = $("errors");
    clear(box);
    box.hidden = !list.length;
    if (!list.length) return;
    var ul = el("ul");
    list.forEach(function (m) { ul.appendChild(el("li", null, m)); });
    box.appendChild(ul);
  }

  function render() {
    var errs = [];
    var i = inputs(errs);
    var r = F.compute(i);
    showErrors((r.ok ? [] : r.errors).concat(errs));
    if (!r.ok) { blank(); return; }

    $("r-main").textContent = len(r.perGarmentM);
    $("r-sub").textContent = len(r.perDozenM, 2) + " per dozen · " + len(r.totalM, 1) + " for " + f(i.orderQty, 0) + " garments";
    $("r-area").textContent = f(r.patternAreaM2, 4) + " m²";
    $("r-n").textContent = String(i.garmentsPerMarker);
    $("r-marker").textContent = len(r.markerLengthM) + " at " + f(i.efficiencyPct, 1) + "%";
    $("r-ply").textContent = len(r.plyLengthM);
    $("r-net").textContent = len(r.perGarmentNetM);
    $("r-gross").textContent = "× " + f(r.grossFactor, 4);
    $("r-per").textContent = len(r.perGarmentM);
    $("r-dozen").textContent = len(r.perDozenM, 2);
    $("r-kg").textContent = r.perGarmentKg == null ? "add GSM" : kg(r.perGarmentKg) + " / " + kg(r.perDozenKg);
    $("r-plies").textContent = f(r.plies, 0) + " × " + i.garmentsPerMarker;
    $("r-cut").textContent = f(r.cutQty, 0) + (r.extraGarments ? " (+" + r.extraGarments + " over order)" : "");
    $("r-total").textContent = len(r.totalM, 2);
    $("r-total-kg").textContent = r.totalKg == null ? "add GSM" : kg(r.totalKg);

    var c = r.cost;
    var unit = i.priceUnit === "kg" ? "kg" : "m";
    $("c-per").textContent = c ? money(c.perGarmentCostMinor) : "add a price";
    $("c-dozen").textContent = c ? money(c.perDozenCostMinor) : "—";
    $("c-base").textContent = c ? money(c.orderBaseMinor) : "—";
    $("c-tax-label").textContent = CUR[state.cur].tax + " at " + f(i.taxBp / 100, 2) + "%" + (i.itc ? " (credited back)" : " (a cost)");
    $("c-tax").textContent = c ? money(c.orderTaxMinor) : "—";
    $("c-invoice").textContent = c ? money(c.orderInvoiceMinor) : "—";
    $("c-cost").textContent = c ? money(c.orderCostMinor) : "—";
    if (c) $("c-per").title = "Priced per " + unit + "; " + (i.itc ? "tax excluded (input tax credit)" : "tax included");

    var sens = $("sens");
    clear(sens);
    r.sensitivity.forEach(function (s) {
      var tr = el("tr", s.deltaPts === 0 ? "cur" : null);
      var label = f(s.efficiencyPct, 1) + "%" + (s.deltaPts === 0 ? " (now)" : " (" + (s.deltaPts > 0 ? "+" : "−") + Math.abs(s.deltaPts) + ")");
      tr.appendChild(el("td", null, label));
      if (!s.possible) {
        var td = el("td", "num", "not possible above 100%");
        td.colSpan = 6;
        tr.appendChild(td);
        sens.appendChild(tr);
        return;
      }
      tr.appendChild(el("td", "num", len(s.markerLengthM)));
      tr.appendChild(el("td", "num", len(s.perGarmentM)));
      tr.appendChild(el("td", "num", len(s.totalM, 1)));
      tr.appendChild(el("td", "num" + (s.diffM < 0 ? " save" : s.diffM > 0 ? " neg" : ""), s.deltaPts === 0 ? "—" : signedLen(s.diffM)));
      tr.appendChild(el("td", "num", money(s.orderCostMinor)));
      tr.appendChild(el("td", "num" + (s.diffCostMinor < 0 ? " save" : s.diffCostMinor > 0 ? " neg" : ""),
        s.diffCostMinor == null ? "—" : s.deltaPts === 0 ? "—" : signedMoney(s.diffCostMinor)));
      sens.appendChild(tr);
    });

    var w = $("warnings");
    clear(w);
    r.warnings.forEach(function (m) { w.appendChild(el("div", "note", m)); });
  }

  // ---- toggles -----------------------------------------------------------------------------
  function press(attr, val) {
    Array.prototype.forEach.call(document.querySelectorAll("[" + attr + "]"), function (b) {
      b.setAttribute("aria-pressed", b.getAttribute(attr) === val ? "true" : "false");
    });
  }
  // Re-express a field in the new unit so the physical length stays the same.
  function convert(input, factor, dp) {
    var v = numOf(input.value);
    if (isFinite(v)) input.value = String(Number((v * factor).toFixed(dp)));
  }
  function setWidthUnit(u) {
    if (u === state.wunit) return;
    var factor = u === "in" ? 1 / F.CM_PER_IN : F.CM_PER_IN;
    WIDTH_IDS.forEach(function (id) { convert($(id), factor, 6); });
    panelRows().forEach(function (tr) {
      var ins = tr.querySelectorAll("input");
      convert(ins[1], factor, 6);
      convert(ins[2], factor, 6);
    });
    state.wunit = u;
    press("data-wunit", u);
    Array.prototype.forEach.call(document.querySelectorAll(".wsuf"), function (s) { s.textContent = u === "in" ? "in" : "cm"; });
    render();
  }
  function setLengthUnit(u) {
    if (u === state.lunit) return;
    convert($("markerLength"), u === "yd" ? 1 / F.M_PER_YD : F.M_PER_YD, 6);
    state.lunit = u;
    press("data-lunit", u);
    Array.prototype.forEach.call(document.querySelectorAll(".lsuf"), function (s) { s.textContent = u; });
    render();
  }
  function setSource(s) {
    state.src = s;
    press("data-src", s);
    Array.prototype.forEach.call(document.querySelectorAll("[data-for]"), function (n) { n.hidden = n.getAttribute("data-for") !== s; });
    $("src-hint").textContent = SRC_HINT[s];
    render();
  }
  function setCur(c) {
    var prev = CUR[state.cur];
    state.cur = c;
    press("data-cur", c);
    Array.prototype.forEach.call(document.querySelectorAll(".cursym"), function (s) { s.textContent = CUR[c].sym; });
    $("tax-name").textContent = CUR[c].tax;
    $("tax-hint").textContent = CUR[c].hint;
    // Only replace the tax rate if the user had not changed it from the other market's default.
    if ($("taxPct").value.trim() === "" || $("taxPct").value.trim() === prev.taxPct) $("taxPct").value = CUR[c].taxPct;
    render();
  }

  function reset() {
    if (state.wunit !== "cm") { state.wunit = "cm"; press("data-wunit", "cm"); Array.prototype.forEach.call(document.querySelectorAll(".wsuf"), function (s) { s.textContent = "cm"; }); }
    if (state.lunit !== "m") { state.lunit = "m"; press("data-lunit", "m"); Array.prototype.forEach.call(document.querySelectorAll(".lsuf"), function (s) { s.textContent = "m"; }); }
    TEXT_IDS.forEach(function (id) { $(id).value = DEFAULTS[id]; });
    $("priceUnit").value = "m";
    $("itc").checked = false;
    $("taxPct").value = CUR[state.cur].taxPct;
    clear($("panel-rows"));
    PANELS.forEach(addPanel);
    setSource("marker");
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-wunit]"), function (b) { b.addEventListener("click", function () { setWidthUnit(b.getAttribute("data-wunit")); }); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-lunit]"), function (b) { b.addEventListener("click", function () { setLengthUnit(b.getAttribute("data-lunit")); }); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-src]"), function (b) { b.addEventListener("click", function () { setSource(b.getAttribute("data-src")); }); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-cur]"), function (b) { b.addEventListener("click", function () { setCur(b.getAttribute("data-cur")); }); });
  TEXT_IDS.concat(["taxPct"]).forEach(function (id) { $(id).addEventListener("input", render); });
  $("priceUnit").addEventListener("change", render);
  $("itc").addEventListener("change", render);
  $("add-panel").addEventListener("click", function () { addPanel(); render(); });
  $("print").addEventListener("click", function () { window.print(); });
  $("reset").addEventListener("click", reset);

  $("tax-hint").textContent = CUR[state.cur].hint;
  reset();
})();

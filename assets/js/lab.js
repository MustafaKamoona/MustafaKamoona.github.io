/* Oil & Gas Instrumentation Lab — calculator forms and visualisations. Maths lives in instcalc.js.
   All calculations run locally; nothing entered here is transmitted. */
(function () {
  "use strict";
  var X = window.InstCalc;
  if (!X) return;

  /* ------------------------------------------------------------------ helpers */
  function num(f, n) { var el = f.elements[n]; return el ? parseFloat(el.value) : NaN; }
  function val(f, n) { var el = f.elements[n]; return el ? (el.type === "checkbox" ? el.checked : el.value) : ""; }
  function fmt(x, d) {
    if (typeof x !== "number" || !isFinite(x)) return "—";
    if (d === undefined) { var a = Math.abs(x); d = a === 0 ? 0 : a >= 10000 ? 0 : a >= 100 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 4 : 6; }
    return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function rows(list) {
    return '<table class="data out-table"><tbody>' + list.map(function (r) {
      var txt = /[A-Za-z(]/.test(String(r[1]).replace(/<[^>]+>/g, "")) ? " txt" : "";
      return '<tr><th scope="row">' + r[0] + '</th><td class="num' + txt + '">' + r[1] + '</td><td class="u">' + (r[2] || "") + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function badge(kind, text) {
    var icon = kind === "ok" ? "✓" : kind === "warn" ? "!" : kind === "info" ? "i" : "✕";
    return '<span class="status ' + kind + '"><span aria-hidden="true">' + icon + "</span>" + esc(text) + "</span>";
  }
  function show(f, html) { f.parentNode.querySelector(".tool-out").innerHTML = html; }
  function showError(f, e) {
    if (!e.userError) console.error(e);
    show(f, '<div class="out-error" role="alert"><b>Check the inputs.</b> ' + esc(e.userError ? e.message : "Unexpected error.") + "</div>");
  }
  function toggle(f, attr, value) {
    Array.prototype.forEach.call(f.querySelectorAll("[" + attr + "]"), function (el) {
      var list = el.getAttribute(attr).split(" ");
      el.hidden = !(list.indexOf("all") >= 0 || list.indexOf(String(value)) >= 0);
    });
  }

  /* generic small line plot: one y-axis; series = [{pts:[[x,y]...], cls}], marks = [{x,y,label}] */
  function plot(o) {
    var W = 460, H = 240, m = { l: 52, r: 12, t: 14, b: 40 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    var X0 = o.xr[0], X1 = o.xr[1], Y0 = o.yr[0], Y1 = o.yr[1];
    var sx = function (x) { return m.l + (x - X0) / (X1 - X0) * iw; }, sy = function (y) { return m.t + (Y1 - y) / (Y1 - Y0) * ih; };
    var g = "";
    (o.xt || []).forEach(function (x) { g += '<line class="gridline" x1="' + sx(x) + '" x2="' + sx(x) + '" y1="' + m.t + '" y2="' + (m.t + ih) + '"/><text x="' + sx(x) + '" y="' + (H - 22) + '" text-anchor="middle">' + fmt(x, o.xd || 0) + "</text>"; });
    (o.yt || []).forEach(function (y) { g += '<line class="gridline" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + sy(y) + '" y2="' + sy(y) + '"/><text x="' + (m.l - 6) + '" y="' + (sy(y) + 4) + '" text-anchor="end">' + fmt(y, o.yd || 0) + "</text>"; });
    (o.bands || []).forEach(function (b) { g += '<rect class="' + b.cls + '" x="' + sx(b.x0) + '" y="' + m.t + '" width="' + Math.max(0, sx(b.x1) - sx(b.x0)) + '" height="' + ih + '"/>'; });
    o.series.forEach(function (s) {
      g += '<path class="pl ' + (s.cls || "") + '" d="' + s.pts.map(function (p, i) { return (i ? "L" : "M") + sx(p[0]).toFixed(1) + "," + sy(Math.max(Y0, Math.min(Y1, p[1]))).toFixed(1); }).join("") + '"/>';
    });
    (o.marks || []).forEach(function (p) {
      g += '<line class="guide" x1="' + sx(p.x) + '" x2="' + sx(p.x) + '" y1="' + sy(p.y) + '" y2="' + (m.t + ih) + '"/><line class="guide" x1="' + m.l + '" x2="' + sx(p.x) + '" y1="' + sy(p.y) + '" y2="' + sy(p.y) + '"/>' +
        '<circle class="mk" cx="' + sx(p.x) + '" cy="' + sy(p.y) + '" r="5"/>' + (p.label ? '<text class="mk-l" x="' + (sx(p.x) + 8) + '" y="' + (sy(p.y) - 8) + '">' + esc(p.label) + "</text>" : "");
    });
    return '<svg class="lab-plot" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label) + '">' + g +
      '<line class="ax" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (m.t + ih) + '" y2="' + (m.t + ih) + '"/>' +
      '<text x="' + (m.l + iw / 2) + '" y="' + (H - 4) + '" text-anchor="middle" class="axl">' + esc(o.xLabel) + "</text>" +
      '<text x="12" y="' + (m.t + ih / 2) + '" text-anchor="middle" class="axl" transform="rotate(-90 12 ' + (m.t + ih / 2) + ')">' + esc(o.yLabel) + "</text></svg>";
  }
  function ticks(a, b, n) {
    var span = b - a, raw = span / (n || 5), p = Math.pow(10, Math.floor(Math.log10(Math.abs(raw)))), s = [1, 2, 2.5, 5, 10].map(function (k) { return k * p; }).filter(function (k) { return k >= raw; })[0];
    var out = [], start = Math.ceil(a / s) * s;
    for (var v = start; v <= b + s * 1e-9; v += s) out.push(+v.toPrecision(12));
    return out;
  }

  /* 4–20 mA signal gauge with NAMUR NE43 bands (0–24 mA) */
  function gauge(I) {
    var W = 460, H = 74, l = 16, r = 16, w = W - l - r, x = function (v) { return l + Math.max(0, Math.min(24, v)) / 24 * w; };
    var th = X.NE43, s = "";
    [[0, th.failLow, "g-fail", "fault"], [th.failLow, th.measLow, "g-gap", ""], [th.measLow, 4, "g-sat", ""], [4, 20, "g-meas", "4–20 mA measurement"],
     [20, th.measHigh, "g-sat", ""], [th.measHigh, th.failHigh, "g-gap", ""], [th.failHigh, 24, "g-fail", "fault"]].forEach(function (b) {
      s += '<rect class="' + b[2] + '" x="' + x(b[0]) + '" y="22" width="' + (x(b[1]) - x(b[0])) + '" height="16"/>';
      if (b[3]) s += '<text x="' + (x(b[0]) + x(b[1])) / 2 + '" y="34" text-anchor="middle" class="g-l">' + b[3] + "</text>";
    });
    [0, 4, 8, 12, 16, 20, 24].forEach(function (v) { s += '<line class="g-t" x1="' + x(v) + '" x2="' + x(v) + '" y1="38" y2="44"/><text x="' + x(v) + '" y="56" text-anchor="middle">' + v + "</text>"; });
    s += '<path class="g-ptr" d="M' + x(I) + ',20 l-7,-12 h14 z"/><text x="' + x(I) + '" y="7" text-anchor="middle" class="g-v">' + fmt(I, 2) + ' mA</text>';
    return '<svg class="gauge" viewBox="0 -10 ' + W + " " + (H + 10) + '" role="img" aria-label="Signal gauge: ' + fmt(I, 2) + ' mA on a 0 to 24 mA scale with NAMUR NE43 bands">' + s +
      '<text x="' + (W - r) + '" y="70" text-anchor="end" class="g-cap">mA · bands per NAMUR NE43 (default thresholds)</text></svg>';
  }

  /* ================================================================== 4–20 mA scaling */
  var KIND = { PIT: ["bar", 0, 10], TIT: ["°C", -50, 150], FIT: ["m³/h", 0, 250], LIT: ["%", 0, 100] };
  function runScale(f) {
    var lrv = num(f, "lrv"), urv = num(f, "urv"), unit = val(f, "unit") || "", rev = val(f, "reversed"), dir = val(f, "dir"), tag = val(f, "tag");
    var I, pv, pct, outside;
    if (dir === "toPv") { var r = X.currentToPv(num(f, "I"), lrv, urv, rev); I = num(f, "I"); pv = r.pv; pct = r.pct; outside = r.outside; }
    else { var r2 = X.pvToCurrent(num(f, "pv"), lrv, urv, rev); I = r2.I; pv = num(f, "pv"); pct = r2.pct; outside = r2.outside; }
    var dg = X.diagnose(Math.max(0, I));
    var lo = Math.min(lrv, urv), hi = Math.max(lrv, urv), pad = (hi - lo) * 0.08;
    var html = '<div class="out-badges">' + badge(outside ? "warn" : "ok", outside ? "Outside 4–20 mA: " + dg.label.toLowerCase() : "Within the 4–20 mA measurement range") + "</div>" + gauge(I) +
      rows([[esc(tag || "Transmitter") + " current", fmt(I, 3), "mA"], ["Process value", fmt(pv), esc(unit)], ["Percent of span", fmt(pct, 2), "%"],
            ["Zero (LRV) ↔ 4 mA", fmt(lrv), esc(unit)], ["Full scale (URV) ↔ 20 mA", fmt(urv), esc(unit)], ["Span", fmt(urv - lrv), esc(unit)],
            ["Sensitivity", fmt(16 / (urv - lrv), 5), "mA per " + esc(unit || "unit")]]) +
      plot({ label: "Linear transfer function of the transmitter", xLabel: "Loop current (mA)", yLabel: "Process value (" + unit + ")",
             xr: [4, 20], yr: [lo - pad, hi + pad], xt: [4, 8, 12, 16, 20], yt: ticks(lo - pad, hi + pad, 5), yd: Math.abs(hi - lo) < 10 ? 1 : 0,
             series: [{ pts: [[4, lrv], [20, urv]], cls: "s1" }], marks: I >= 4 && I <= 20 ? [{ x: I, y: pv, label: fmt(pv) + " " + unit }] : [] });
    if (outside) html += '<p class="out-note">A linear transmitter saturates near its range limits; values outside 4–20 mA may indicate a fault rather than a real process value. See the diagnostics tab.</p>';
    show(f, html);
  }

  /* ================================================================== loop voltage budget */
  function runBudget(f) {
    var o = { Vs: num(f, "Vs"), Vmin: num(f, "Vmin"), Vmax: num(f, "Vmax"), Rrx: num(f, "Rrx"), Rcable: num(f, "len") / 1000 * num(f, "ohmkm") * 2,
              Rother: num(f, "Rother"), Vdrop: num(f, "Vdrop"), I: num(f, "I"), Iworst: num(f, "Iw") };
    var r = X.loopBudget(o), segs = [["Transmitter", r.Vtx, "b-tx"], ["Receiver", r.VRrx, "b-rx"], ["Cable", r.VRcable, "b-cb"], ["Other R", r.VRother, "b-ot"], ["Barrier/isolator", o.Vdrop, "b-is"]];
    var W = 460, l = 10, w = W - 20, x = l, bar = "";
    segs.forEach(function (s) {
      var sw = Math.max(0, s[1]) / o.Vs * w; if (sw <= 0) return;
      bar += '<rect class="' + s[2] + '" x="' + x + '" y="20" width="' + sw + '" height="26"><title>' + s[0] + ": " + fmt(s[1], 2) + " V</title></rect>";
      if (sw > 46) bar += '<text x="' + (x + sw / 2) + '" y="37" text-anchor="middle" class="b-l">' + fmt(s[1], 1) + " V</text>";
      x += sw;
    });
    var vm = l + Math.min(o.Vs, o.Vmin) / o.Vs * w;
    bar += '<line class="b-min" x1="' + vm + '" x2="' + vm + '" y1="12" y2="54"/><text x="' + vm + '" y="10" text-anchor="middle" class="b-v">Vmin ' + fmt(o.Vmin, 1) + " V</text>";
    var legend = segs.filter(function (s) { return s[1] > 0; }).map(function (s) { return '<span><i class="' + s[2] + '"></i>' + s[0] + "</span>"; }).join("");
    var html = '<div class="out-badges">' + (r.ok ? badge("ok", "Transmitter keeps ≥ Vmin up to " + fmt(o.Iworst, 1) + " mA") : badge("bad", "Insufficient voltage at " + fmt(o.Iworst, 1) + " mA")) +
      (r.overVoltage ? badge("bad", "Exceeds transmitter maximum voltage") : "") + "</div>" +
      '<svg class="budget" viewBox="0 0 ' + W + ' 60" role="img" aria-label="Voltage budget at ' + fmt(o.I, 1) + ' mA">' + bar + '</svg><div class="legend small">' + legend + "</div>" +
      rows([["Total loop resistance", fmt(r.Rtot, 1), "Ω"], ["Voltage across receiver at " + fmt(o.I, 1) + " mA", fmt(r.VRrx, 3), "V"],
            ["Cable round-trip resistance", fmt(o.Rcable, 1), "Ω"], ["Transmitter terminal voltage at " + fmt(o.I, 1) + " mA", fmt(r.Vtx, 2), "V"],
            ["Margin above Vmin at " + fmt(o.I, 1) + " mA", fmt(r.margin, 2), "V"], ["Margin at worst-case " + fmt(o.Iworst, 1) + " mA", fmt(r.marginWorst, 2), "V"],
            ["Maximum allowable loop resistance", fmt(r.RmaxAllowed, 0), "Ω"], ["Remaining resistance headroom", fmt(r.RheadRoom, 0), "Ω"],
            ["Minimum supply for this loop", fmt(r.VsMinRequired, 2), "V"]]);
    show(f, html);
  }

  /* ================================================================== resistor / voltage */
  function runRes(f) {
    var R = num(f, "R"), W = num(f, "W"), r = X.resistorSignal(R, 4, 20, W), Iw = num(f, "Iw"), Pw = Math.pow(Iw / 1000, 2) * R;
    var html = '<div class="out-badges">' + (Pw <= 0.5 * W ? badge("ok", "Below 50 % of rating at " + fmt(Iw, 1) + " mA") : Pw <= W ? badge("warn", "Above 50 % of rating — consider a larger resistor") : badge("bad", "Exceeds the power rating")) + "</div>" +
      rows([["4 mA → voltage", fmt(r.Vmin, 3), "V"], ["20 mA → voltage", fmt(r.Vmax, 3), "V"], ["Signal span", fmt(r.Vmax - r.Vmin, 3), "V"],
            ["Dissipation at 20 mA", fmt(r.Pmax * 1000, 1), "mW"], ["Dissipation at " + fmt(Iw, 1) + " mA", fmt(Pw * 1000, 1), "mW"], ["Rating", fmt(W * 1000, 0), "mW"]]);
    var V = num(f, "Vm"), Im = num(f, "Im");
    if (isFinite(V) && isFinite(Im) && Im > 0) { var o = X.ohmsLaw(V, Im); html += "<h3>From a measured voltage and current</h3>" + rows([["Resistance R = V / I", fmt(o.R, 2), "Ω"], ["Power P = V · I", fmt(o.P * 1000, 2), "mW"]]); }
    show(f, html);
  }

  /* ================================================================== diagnostics */
  function runDiag(f) {
    var th = { open: num(f, "open"), failLow: num(f, "failLow"), measLow: num(f, "measLow"), measHigh: num(f, "measHigh"), failHigh: num(f, "failHigh"), implausible: num(f, "implausible") };
    var I = num(f, "I"), d = X.diagnose(I, th), kind = d.severity === "ok" ? "ok" : d.severity === "warn" ? "warn" : "bad";
    show(f, '<div class="out-badges">' + badge(kind, d.label) + "</div>" + gauge(I) +
      "<h3>Possible causes</h3><ul class=\"causes\">" + d.causes.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul>" +
      '<p class="out-note">One current reading is not a diagnosis. Confirm with the transmitter’s own diagnostics (HART/local display), a loop calibrator or multimeter, the voltage at the transmitter terminals and the AI channel status, following site procedures and permits.</p>');
  }

  /* ================================================================== pressure */
  function runPconv(f) {
    var v = num(f, "v"), from = val(f, "from"), ref = val(f, "ref"), patm = num(f, "patm"), patmU = val(f, "patmU");
    var inPa = X.pConvert(v, from, "Pa"), atmPa = X.pConvert(patm, patmU, "Pa");
    var gaugePa, absPa;
    if (ref === "g") { gaugePa = inPa; absPa = X.gaugeToAbs(inPa, atmPa); } else if (ref === "a") { absPa = inPa; gaugePa = X.absToGauge(inPa, atmPa); }
    var units = ["Pa", "kPa", "MPa", "bar", "mbar", "psi", "atm", "kgf/cm²", "mmHg", "inHg", "mmH2O", "mH2O", "inH2O"];
    var list = units.map(function (u) { return [u, fmt(X.pConvert(inPa, "Pa", u), undefined), ref === "d" ? "differential" : ref === "g" ? "gauge" : "absolute"]; });
    var html = "";
    if (ref !== "d") html += rows([["Gauge pressure", fmt(X.pConvert(gaugePa, "Pa", from)), from + " g"], ["Absolute pressure", fmt(X.pConvert(absPa, "Pa", from)), from + " a"],
                                   ["Atmospheric reference used", fmt(X.pConvert(atmPa, "Pa", from)), from]]);
    html += "<h3>Unit conversions</h3>" + rows(list) + '<p class="out-note">Water-column units use 1000 kg/m³ and g = 9.80665 m/s²; mmHg/inHg are conventional (13 595.1 kg/m³). Real water and mercury columns depend on temperature.</p>';
    show(f, html);
  }
  function runHydro(f) {
    var rho = num(f, "rho"), h = num(f, "h"), gg = num(f, "g"), p = X.hydrostatic(rho, h, gg), u = val(f, "unit");
    show(f, rows([["Hydrostatic pressure ρ·g·h", fmt(X.pConvert(p, "Pa", u)), u], ["", fmt(p / 1000, 3), "kPa"], ["", fmt(p / 1e5, 5), "bar"], ["", fmt(X.pConvert(p, "Pa", "psi"), 4), "psi"]]) +
      '<p class="out-note">Static liquid of uniform density; excludes the pressure acting on the liquid surface (add it for absolute pressure).</p>');
  }
  function runPrange(f) {
    var lrv = num(f, "lrv"), urv = num(f, "urv"), url = num(f, "url"), u = val(f, "unit"), r = X.rangeInfo(lrv, urv, url);
    var list = [["Span (URV − LRV)", fmt(r.span), u], ["Pressure at 12 mA (50 %)", fmt(lrv + r.span / 2), u]];
    if (r.turndown) list.push(["Turndown (URL / span)", fmt(r.turndown, 2), ": 1"]);
    var html = (r.urvWithinUrl === false ? '<div class="out-badges">' + badge("bad", "Calibrated range exceeds the sensor’s upper range limit") + "</div>" : "") + rows(list);
    html += '<p class="out-note">Check the manufacturer’s minimum span and accuracy at the chosen turndown; accuracy usually degrades as turndown increases.</p>';
    show(f, html);
  }

  /* ================================================================== temperature */
  function runRtd(f) {
    var R0 = num(f, "R0"), dir = val(f, "dir"), t, R;
    if (dir === "toR") { t = num(f, "t"); R = X.rtdResistance(t, R0); } else { R = num(f, "R"); t = X.rtdTemperature(R, R0); }
    var pts = []; for (var x = -200; x <= 850; x += 10) pts.push([x, X.rtdResistance(x, R0)]);
    var lin = [[-200, R0 * (1 - 200 * 0.00385)], [850, R0 * (1 + 850 * 0.00385)]];
    show(f, rows([["Temperature", fmt(t, 3), "°C"], ["Resistance", fmt(R, 4), "Ω"], ["R / R0", fmt(R / R0, 6), ""], ["Region", t < 0 ? "−200…0 °C (includes C term)" : "0…850 °C (quadratic)", ""]]) +
      plot({ label: "Pt RTD resistance versus temperature", xLabel: "Temperature (°C)", yLabel: "Resistance (Ω)", xr: [-200, 850], yr: [0, R0 * 4.2], xt: [-200, 0, 200, 400, 600, 850], yt: ticks(0, R0 * 4.2, 5),
            series: [{ pts: lin, cls: "s2 dash" }, { pts: pts, cls: "s1" }], marks: [{ x: t, y: R, label: fmt(R, 2) + " Ω" }] }) +
      '<p class="legend-inline"><i class="k"></i>IEC 60751 curve <i class="k dash2"></i>straight line using α = 0.00385 /°C (for comparison only)</p>');
  }

  /* ================================================================== flow */
  function runDpFlow(f) {
    var dpMax = num(f, "dpMax"), qMax = num(f, "qMax"), qu = val(f, "qu"), mode = val(f, "mode"), cutoff = num(f, "cutoff"), rho = num(f, "rho"), r, I;
    if (mode === "dp") { r = X.dpToFlow(num(f, "dp"), dpMax, qMax); I = r.Ilinear; }
    else { I = num(f, "I"); var s = X.sqrtCurrentToFlow(I, qMax, cutoff); r = { q: s.flow, flowPct: s.flowPct, dpPct: s.dpPct, Ilinear: I, Isqrt: 4 + 16 * s.flowPct / 100, cut: s.cutoffActive }; }
    var pts = []; for (var k = 0; k <= 100; k += 2) pts.push([k, 100 * Math.sqrt(k / 100)]);
    var list = [["Flow", fmt(r.q), qu], ["Flow (% of max)", fmt(r.flowPct, 2), "%"], ["DP (% of max)", fmt(r.dpPct, 2), "%"],
                ["Output if transmitter sends DP (linear)", fmt(r.Ilinear, 3), "mA"], ["Output if transmitter extracts √", fmt(r.Isqrt, 3), "mA"]];
    if (isFinite(rho) && rho > 0) list.push(["Mass flow (ρ · Q)", fmt(X.mConvert(rho * X.qConvert(r.q, qu, "m³/s"), "kg/s", "kg/h")), "kg/h"]);
    var html = (r.cut ? '<div class="out-badges">' + badge("info", "Low-flow cut-off active: flow reported as zero") + "</div>" : "") + rows(list) +
      plot({ label: "Square-root relationship between DP and flow", xLabel: "Differential pressure (% of max)", yLabel: "Flow (% of max)", xr: [0, 100], yr: [0, 100], xt: [0, 25, 50, 75, 100], yt: [0, 25, 50, 75, 100],
            series: [{ pts: [[0, 0], [100, 100]], cls: "s2 dash" }, { pts: pts, cls: "s1" }], marks: [{ x: r.dpPct, y: r.flowPct, label: fmt(r.flowPct, 1) + " %" }] }) +
      '<p class="out-note">At 25 % DP the flow is 50 %: low-range resolution is poor, which is why low-flow cut-offs are used. Assumes constant density and a fixed discharge coefficient; it does not size or verify a primary element.</p>';
    show(f, html);
  }
  function runQconv(f) {
    var v = num(f, "v"), from = val(f, "from");
    var list = Object.keys(X.Q_UNITS).map(function (u) { return [u, fmt(X.qConvert(v, from, u)), "volumetric"]; });
    var rho = num(f, "rho");
    if (isFinite(rho) && rho > 0) { var kgs = rho * X.qConvert(v, from, "m³/s"); Object.keys(X.M_UNITS).forEach(function (u) { list.push([u, fmt(X.mConvert(kgs, "kg/s", u)), "mass at ρ = " + fmt(rho, 1) + " kg/m³"]); }); }
    show(f, rows(list) + '<p class="out-note">bbl = 42 US gallons (oil barrel); US gpm = US gallons per minute. Gas volumes require reference (standard) conditions, which this converter does not apply.</p>');
  }

  /* ================================================================== level */
  function tankSvg(o, r) {
    var tx = 60, ty = 20, tw = 150, th = 200, frac = Math.max(0, Math.min(1, r.h / o.hMax)), fill = th * frac * (o.hMax / (o.mode === "wet" ? o.H : o.hMax));
    var liquidTop = ty + th - Math.min(th, fill);
    var s = '<rect class="tank" x="' + tx + '" y="' + ty + '" width="' + tw + '" height="' + th + '" rx="10"/>' +
      '<rect class="liquid" x="' + (tx + 2) + '" y="' + liquidTop + '" width="' + (tw - 4) + '" height="' + (ty + th - liquidTop - 2) + '"/>';
    var lowY = ty + th - 6;
    s += '<line class="pipe" x1="' + (tx + tw) + '" y1="' + lowY + '" x2="' + (tx + tw + 70) + '" y2="' + lowY + '"/><text x="' + (tx + tw + 8) + '" y="' + (lowY - 6) + '" class="tl">HP tap</text>';
    s += '<rect class="dpcell" x="' + (tx + tw + 70) + '" y="' + (lowY - 14 + (o.d > 0 ? 20 : 0)) + '" width="44" height="28" rx="5"/><text x="' + (tx + tw + 92) + '" y="' + (lowY + 5 + (o.d > 0 ? 20 : 0)) + '" text-anchor="middle" class="tl b">LT</text>';
    if (o.mode !== "open") {
      var upY = ty + 10;
      s += '<line class="pipe ' + (o.mode === "wet" ? "wet" : "") + '" x1="' + (tx + tw) + '" y1="' + upY + '" x2="' + (tx + tw + 120) + '" y2="' + upY + '"/><line class="pipe ' + (o.mode === "wet" ? "wet" : "") + '" x1="' + (tx + tw + 120) + '" y1="' + upY + '" x2="' + (tx + tw + 120) + '" y2="' + (lowY + (o.d > 0 ? 20 : 0)) + '"/>' +
        '<text x="' + (tx + tw + 126) + '" y="' + (upY + 40) + '" class="tl">' + (o.mode === "wet" ? "wet leg (seal fluid)" : "dry leg (gas)") + "</text>";
    } else s += '<text x="' + (tx + tw / 2) + '" y="' + (ty - 6) + '" text-anchor="middle" class="tl">open to atmosphere</text>';
    s += '<text x="' + (tx + tw / 2) + '" y="' + (liquidTop + 18) + '" text-anchor="middle" class="tl b">' + fmt(r.h, 2) + " m</text>";
    return '<svg class="tank-svg" viewBox="0 0 400 240" role="img" aria-label="Tank with liquid level ' + fmt(r.h, 2) + ' metres, ' + o.mode + ' arrangement">' + s + "</svg>";
  }
  function runLevel(f) {
    var mode = val(f, "mode"), u = val(f, "unit");
    var o = { mode: mode, dp: X.pConvert(num(f, "dp"), u, "Pa"), rhoL: num(f, "rhoL"), g: 9.80665, d: num(f, "d"), hMax: num(f, "hMax"), rhoW: num(f, "rhoW"), H: num(f, "H") };
    var r = X.level(o);
    show(f, '<div class="out-badges">' + (r.outside ? badge("warn", "Computed level is outside 0 … " + fmt(o.hMax, 2) + " m — check inputs or calibration") : badge("ok", "Level within the measuring range")) + "</div>" +
      '<div class="tank-wrap">' + tankSvg(o, r) + "</div>" +
      rows([["Level above the lower (HP) tap", fmt(r.h, 3), "m"], ["Percent of measuring range", fmt(r.pct, 2), "%"],
            ["Transmitter LRV (level 0)", fmt(X.pConvert(r.lrv, "Pa", u), 4), u], ["Transmitter URV (level = range)", fmt(X.pConvert(r.urv, "Pa", u), 4), u],
            ["Expected output at this level (linear)", fmt(4 + 16 * (o.dp - r.lrv) / (r.urv - r.lrv), 3), "mA"]]) +
      '<p class="out-note">' + (r.lrv < 0 ? "Negative LRV: the wet leg requires zero elevation in the transmitter calibration. " : r.lrv > 0 ? "Positive LRV: mounting below the tap requires zero suppression. " : "") +
      "Assumes uniform, known liquid density (temperature effects ignored), a negligible gas-phase head and impulse lines completely filled as stated.</p>");
  }

  /* ================================================================== valve */
  function valveSvg(pct, failText) {
    var stroke = 40, stemY = 70 + (1 - pct / 100) * stroke;
    return '<svg class="valve-svg" viewBox="0 0 220 200" role="img" aria-label="Valve at ' + fmt(pct, 1) + ' percent commanded travel">' +
      '<path class="act" d="M50,20 h120 a10,10 0 0 1 10,10 v18 h-140 v-18 a10,10 0 0 1 10,-10 z"/><text x="110" y="40" text-anchor="middle" class="tl">actuator</text>' +
      '<rect class="stem" x="106" y="48" width="8" height="' + (stemY - 48 + 30) + '"/>' +
      '<path class="body" d="M30,120 h50 l10,-18 h40 l10,18 h50 v40 h-50 l-10,18 h-40 l-10,-18 h-50 z"/>' +
      '<rect class="plug" x="96" y="' + (stemY + 30) + '" width="28" height="16" rx="3"/>' +
      '<text x="110" y="196" text-anchor="middle" class="tl b">' + fmt(pct, 1) + ' % travel (commanded)</text>' +
      (failText ? '<text x="110" y="12" text-anchor="middle" class="tl">' + esc(failText) + "</text>" : "") + "</svg>";
  }
  function runValve(f) {
    var I = num(f, "I"), action = val(f, "action"), kind = val(f, "char"), R = num(f, "R"), act = val(f, "actual"), fail = val(f, "fail");
    var c = X.valveCommand(I, action), fx = X.inherent(c.pct / 100, kind, R);
    var actual = parseFloat(act), dev = isFinite(actual) ? actual - c.pct : NaN;
    var pts = { linear: [], equal: [], quick: [] };
    for (var k = 0; k <= 100; k += 2) { pts.linear.push([k, 100 * X.inherent(k / 100, "linear")]); pts.equal.push([k, 100 * X.inherent(k / 100, "equal", R)]); pts.quick.push([k, 100 * X.inherent(k / 100, "quick")]); }
    var failText = fail === "FC" ? "air-to-open · fail closed (FC)" : "air-to-close · fail open (FO)";
    var html = '<div class="out-badges">' + (c.signalLost ? badge("bad", "Signal below 3.6 mA: treat as signal loss — the valve goes to its configured fail/safe position") : c.saturated ? badge("warn", "Command outside 4–20 mA: travel limited to 0–100 %") : badge("ok", "Valid 4–20 mA command")) + "</div>" +
      '<div class="valve-wrap">' + valveSvg(c.signalLost ? (fail === "FC" ? 0 : 100) : c.pct, failText) + "</div>" +
      rows([["Commanded travel", fmt(c.pct, 2), "%"], ["Inherent relative Cv at this travel (" + (kind === "equal" ? "equal %" : kind) + ")", fmt(fx * 100, 2), "% of rated Cv"],
            ["Actual travel (feedback)", isFinite(actual) ? fmt(actual, 2) : "not entered", "%"], ["Position deviation", isFinite(dev) ? (dev >= 0 ? "+" : "") + fmt(dev, 2) : "—", "%"]]) +
      plot({ label: "Inherent flow characteristics", xLabel: "Travel (%)", yLabel: "Relative flow coefficient (%)", xr: [0, 100], yr: [0, 100], xt: [0, 25, 50, 75, 100], yt: [0, 25, 50, 75, 100],
            series: [{ pts: pts.quick, cls: "s3" }, { pts: pts.linear, cls: "s2" }, { pts: pts.equal, cls: "s1" }], marks: [{ x: c.pct, y: fx * 100 }] }) +
      '<p class="legend-inline"><i class="k"></i>equal % (R = ' + fmt(R, 0) + ') <i class="k k2"></i>linear <i class="k k3"></i>quick opening (illustrative)</p>' +
      '<p class="out-note">Travel is not flow. The installed flow also depends on the pressure drop across the valve, which changes with flow and with the rest of the system. Inherent curves assume constant ΔP. Real equal-percentage valves deviate near the closed position.</p>';
    show(f, html);
  }

  /* ================================================================== process control simulator */
  function respChart(t, series, yLabel, yr, label) {
    var tEnd = t[t.length - 1], step = Math.max(1, Math.floor(t.length / 400));
    var ser = series.map(function (s) { var p = []; for (var i = 0; i < t.length; i += step) p.push([t[i], s.v[i]]); return { pts: p, cls: s.cls }; });
    return plot({ label: label, xLabel: "Time (s)", yLabel: yLabel, xr: [0, tEnd], yr: yr, xt: ticks(0, tEnd, 6), yt: ticks(yr[0], yr[1], 5), series: ser });
  }
  function runPid(f) {
    var o = { mode: val(f, "mode"), K: num(f, "K"), tau: num(f, "tau"), theta: num(f, "theta"), dt: 0.05, tEnd: num(f, "tEnd"),
              Kc: num(f, "Kc"), Ti: num(f, "Ti"), Td: num(f, "Td"), N: 10, dOnPv: true, limits: true,
              sp0: num(f, "sp0"), sp1: num(f, "sp1"), tSp: num(f, "tSp"), dist: num(f, "dist"), tDist: num(f, "tDist"), uStep: num(f, "uStep"), tU: num(f, "tSp") };
    if (!(o.Ti > 0)) o.Ti = NaN;
    if (o.mode === "open") { o.u0 = o.sp0 / o.K; }
    var r = X.simulateLoop(o), m = r.metrics;
    var all = r.y.concat(r.sp), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = Math.max(2, (hi - lo) * 0.1);
    var html = respChart(r.t, [{ v: r.sp, cls: "s2 dash" }, { v: r.y, cls: "s1" }], "Process variable (%)", [Math.max(-5, Math.floor(lo - pad)), Math.min(110, Math.ceil(hi + pad))], "Process variable and setpoint") +
      '<p class="legend-inline"><i class="k"></i>process variable PV <i class="k dash2"></i>setpoint SP</p>' +
      respChart(r.t, [{ v: r.u, cls: "s3" }], "Controller output (%)", [0, 100], "Controller output") +
      '<p class="legend-inline"><i class="k k3"></i>controller output (limited to 0–100 %)</p>';
    var list = [["Model", "PV = K·e<sup>−θs</sup>/(τs + 1) · (CO + disturbance)", ""], ["Dead time used", fmt(r.thetaUsed, 2), "s"]];
    if (o.mode === "closed" && o.sp1 !== o.sp0) list.push(["Overshoot", fmt(m.overshootPct, 1), "%"], ["Settling time (±2 % of step)", isFinite(m.settlingTime) ? fmt(m.settlingTime, 1) : "not settled", "s"]);
    list.push(["Integral of absolute error", fmt(m.iae, 1), "%·s"], ["Final PV", fmt(m.final, 2), "%"]);
    show(f, html + rows(list));
  }
  var PID_PRESETS = {
    moderate: { Kc: 1.0, Ti: 12, Td: 0 }, aggressive: { Kc: 3.0, Ti: 4, Td: 0 }, sluggish: { Kc: 0.4, Ti: 30, Td: 0 }, pid: { Kc: 1.6, Ti: 10, Td: 1.5 }, ponly: { Kc: 1.0, Ti: 0, Td: 0 }
  };

  /* ================================================================== wiring */
  var RUN = { scale: runScale, budget: runBudget, res: runRes, diag: runDiag, pconv: runPconv, hydro: runHydro, prange: runPrange, rtd: runRtd,
              dpflow: runDpFlow, qconv: runQconv, level: runLevel, valve: runValve, pid: runPid };
  var EXAMPLES = {
    scale: { tag: "PIT-101", kind: "PIT", lrv: 0, urv: 10, unit: "bar", dir: "toPv", I: 12, pv: 5 },
    budget: { Vs: 24, Vmin: 10.5, Vmax: 42, Rrx: 250, len: 500, ohmkm: 36.7, Rother: 0, Vdrop: 0, I: 20, Iw: 22 },
    res: { R: 250, W: 0.25, Iw: 22, Vm: 3, Im: 12 },
    diag: { I: 3.5, open: 0.5, failLow: 3.6, measLow: 3.8, measHigh: 20.5, failHigh: 21, implausible: 24 },
    pconv: { v: 5, from: "bar", ref: "g", patm: 1.01325, patmU: "bar" },
    hydro: { rho: 1000, h: 10, g: 9.80665, unit: "kPa" },
    prange: { lrv: 0, urv: 10, url: 40, unit: "bar" },
    rtd: { R0: 100, dir: "toT", t: 100, R: 138.5055 },
    dpflow: { mode: "I", dpMax: 250, qMax: 120, qu: "m³/h", I: 8, dp: 62.5, cutoff: 6, rho: 850 },
    qconv: { v: 100, from: "m³/h", rho: 850 },
    level: { mode: "wet", unit: "mbar", dp: X.pConvert(850 * 9.80665 * 2.5 - 1000 * 9.80665 * 5, "Pa", "mbar"), rhoL: 850, d: 0, hMax: 5, rhoW: 1000, H: 5 },
    valve: { I: 12, action: "direct", char: "equal", R: 50, actual: "", fail: "FC" },
    pid: { mode: "closed", K: 1.5, tau: 10, theta: 2, tEnd: 120, Kc: 1.0, Ti: 12, Td: 0, sp0: 40, sp1: 60, tSp: 5, dist: 10, tDist: 70, uStep: 10 }
  };

  Array.prototype.forEach.call(document.querySelectorAll("form.tool-form[data-lab]"), function (form) {
    var tool = form.getAttribute("data-lab");
    function refresh() {
      if (tool === "scale") toggle(form, "data-dir", val(form, "dir"));
      if (tool === "rtd") toggle(form, "data-dir", val(form, "dir"));
      if (tool === "dpflow") toggle(form, "data-mode", val(form, "mode"));
      if (tool === "pconv") toggle(form, "data-ref", val(form, "ref"));
      if (tool === "level") toggle(form, "data-mode", val(form, "mode"));
      if (tool === "valve") toggle(form, "data-char", val(form, "char"));
      if (tool === "pid") toggle(form, "data-mode", val(form, "mode"));
    }
    function go() { try { RUN[tool](form); } catch (e) { showError(form, e); } }
    form.addEventListener("submit", function (e) { e.preventDefault(); go(); });
    form.addEventListener("change", function (e) {
      if (tool === "scale" && e.target.name === "kind" && KIND[e.target.value]) {
        var k = KIND[e.target.value]; form.elements.unit.value = k[0]; form.elements.lrv.value = k[1]; form.elements.urv.value = k[2];
        form.elements.tag.value = e.target.value + "-101";
      }
      if (tool === "pid" && e.target.name === "preset" && PID_PRESETS[e.target.value]) {
        var p = PID_PRESETS[e.target.value]; form.elements.Kc.value = p.Kc; form.elements.Ti.value = p.Ti; form.elements.Td.value = p.Td;
      }
      refresh(); go();
    });
    form.addEventListener("reset", function () { setTimeout(function () { refresh(); show(form, '<div class="out-empty">Enter values and press <b>Calculate</b>.</div>'); }, 0); });
    var ex = form.querySelector("[data-example]");
    if (ex) ex.addEventListener("click", function () {
      var v = EXAMPLES[tool];
      Object.keys(v).forEach(function (k) { if (form.elements[k]) form.elements[k].value = typeof v[k] === "number" ? +v[k].toPrecision(10) : v[k]; });
      refresh(); go();
    });
    refresh(); go();
  });
})();

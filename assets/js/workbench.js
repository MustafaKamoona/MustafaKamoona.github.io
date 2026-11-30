/* Calibration & loop-check workbench and troubleshooting exercises.
   Uses instcalc.js (calibration, asFound, loopCheck, diagnose, fitModel) and loopsim.js (loop scenarios). */
(function () {
  "use strict";
  var X = window.InstCalc, L = window.LoopSim, K = window.LabKit;
  if (!X || !K) return;
  var fmt = K.fmt, esc = K.esc;
  function num(f, n) { return parseFloat(f.elements[n].value); }

  /* ======================= calibration ======================= */
  var cal = document.getElementById("cal-form");
  if (cal) {
    var PTS = [0, 25, 50, 75, 100];
    var body = cal.querySelector("tbody");
    function rowsHtml() {
      var lrv = num(cal, "lrv"), urv = num(cal, "urv"), unit = esc(cal.elements.unit.value);
      return PTS.map(function (p, i) {
        var pv = lrv + (urv - lrv) * p / 100, I = 4 + 16 * p / 100;
        return '<tr><td class="num">' + p + ' %</td><td class="num">' + fmt(pv, 3) + " " + unit + '</td><td class="num">' + fmt(I, 3) + '</td>' +
          '<td><label class="sr-only" for="m' + i + '">Measured output at ' + p + ' %</label><input id="m' + i + '" name="m' + i + '" type="number" step="any" inputmode="decimal" class="cal-in" value="' + (cal.elements["m" + i] ? cal.elements["m" + i].value : "") + '"></td>' +
          '<td class="num" data-e="' + i + '">—</td><td class="num" data-p="' + i + '">—</td><td data-r="' + i + '">—</td></tr>';
      }).join("");
    }
    function rebuild() { var keep = PTS.map(function (p, i) { return cal.elements["m" + i] ? cal.elements["m" + i].value : ""; }); body.innerHTML = rowsHtml(); keep.forEach(function (v, i) { cal.elements["m" + i].value = v; }); }
    function assess() {
      var out = document.getElementById("cal-out");
      try {
        var lrv = num(cal, "lrv"), urv = num(cal, "urv"), tol = num(cal, "tol");
        var pts = PTS.map(function (p, i) { var v = parseFloat(cal.elements["m" + i].value); return { pct: p, measured: isFinite(v) ? v : undefined }; });
        var r = X.calibration(lrv, urv, pts, tol);
        r.rows.forEach(function (row, i) {
          cal.querySelector('[data-e="' + i + '"]').textContent = isFinite(row.errMA) ? (row.errMA >= 0 ? "+" : "") + fmt(row.errMA, 3) : "—";
          cal.querySelector('[data-p="' + i + '"]').textContent = isFinite(row.errPct) ? (row.errPct >= 0 ? "+" : "") + fmt(row.errPct, 2) : "—";
          cal.querySelector('[data-r="' + i + '"]').innerHTML = row.pass === null ? "—" : K.badge(row.pass ? "ok" : "bad", row.pass ? "pass" : "fail");
        });
        var W = 460, H = 200, m = { l: 46, r: 12, t: 12, b: 32 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
        var lim = Math.max(tol * 2, r.maxAbsErrPct * 1.2 || 0, 0.5), Y = function (v) { return m.t + (lim - v) / (2 * lim) * ih; }, Xp = function (p) { return m.l + p / 100 * iw; };
        var g = '<line class="gridline" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>' +
          '<rect class="tol-band" x="' + m.l + '" y="' + Y(tol) + '" width="' + iw + '" height="' + (Y(-tol) - Y(tol)) + '"/>';
        [-lim, -tol, 0, tol, lim].forEach(function (v) { g += '<text x="' + (m.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + fmt(v, 2) + "</text>"; });
        PTS.forEach(function (p) { g += '<text x="' + Xp(p) + '" y="' + (H - 12) + '" text-anchor="middle">' + p + " %</text>"; });
        var pts2 = r.rows.filter(function (x) { return isFinite(x.errPct); });
        g += '<path class="pl s1" d="' + pts2.map(function (x, i) { return (i ? "L" : "M") + Xp(x.pct) + "," + Y(Math.max(-lim, Math.min(lim, x.errPct))); }).join("") + '"/>';
        pts2.forEach(function (x) { g += '<circle class="mk' + (x.pass ? "" : " bad") + '" cx="' + Xp(x.pct) + '" cy="' + Y(Math.max(-lim, Math.min(lim, x.errPct))) + '" r="5"/>'; });
        var verdict = r.complete ? (r.pass ? K.badge("ok", "All points within ±" + tol + " % of span") : K.badge("bad", "Out of tolerance: adjustment or further investigation needed")) : K.badge("info", "Enter all five measured values");
        out.innerHTML = '<div class="out-badges">' + verdict + "</div>" +
          '<svg class="lab-plot" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Calibration error at each test point">' + g + "</svg>" +
          '<p class="legend-inline"><i class="k"></i>error (% of span) <span class="tol-key"></span>tolerance band</p>' +
          '<p class="out-note">Maximum |error| ' + (isFinite(r.maxAbsErrPct) ? fmt(r.maxAbsErrPct, 3) + " % of span" : "—") +
          ". This is an as-found assessment against the tolerance you set; an actual calibration also needs a traceable reference standard, stable conditions, documented procedures and, where required, adjustment and an as-left test.</p>";
      } catch (e) { out.innerHTML = '<div class="out-error" role="alert"><b>Check the inputs.</b> ' + esc(e.userError ? e.message : "Unexpected error.") + "</div>"; }
    }
    cal.addEventListener("input", function (e) { if (["lrv", "urv", "unit"].indexOf(e.target.name) >= 0) rebuild(); assess(); });
    cal.querySelector("[data-simulate]").addEventListener("click", function () {
      var z = num(cal, "zero"), s = num(cal, "span");
      PTS.forEach(function (p, i) { cal.elements["m" + i].value = (+X.asFound(p, z, s).toFixed(3)); });
      assess();
    });
    cal.querySelector("[data-clear]").addEventListener("click", function () { PTS.forEach(function (p, i) { cal.elements["m" + i].value = ""; }); assess(); });
    rebuild(); PTS.forEach(function (p, i) { cal.elements["m" + i].value = (+X.asFound(p, 0.2, -0.6).toFixed(3)); }); assess();
  }

  /* ======================= loop check ======================= */
  var lc = document.getElementById("lc-form");
  if (lc) {
    function run() {
      var out = document.getElementById("lc-out");
      try {
        var o = { I: num(lc, "I"), txLrv: num(lc, "txLrv"), txUrv: num(lc, "txUrv"), aiLrv: num(lc, "aiLrv"), aiUrv: num(lc, "aiUrv"), tolPct: num(lc, "tol"), observed: lc.elements.obs.value };
        var r = X.loopCheck(o), unit = esc(lc.elements.unit.value);
        var badges = (r.rangesMatch ? K.badge("ok", "Transmitter and AI ranges match") : K.badge("warn", "Transmitter and AI ranges differ")) +
          (r.pass === undefined ? K.badge("info", "Enter the value shown in the DCS") : r.pass ? K.badge("ok", "DCS value within tolerance") : K.badge("bad", "DCS value outside tolerance"));
        var rows = [["Injected current", fmt(o.I, 3), "mA"], ["Percent of span", fmt(r.pct, 2), "%"], ["Field value for this current (transmitter range)", fmt(r.fieldPv, 3), unit],
                    ["Expected DCS value (AI scaling)", fmt(r.dcsExpected, 3), unit]];
        if (r.pass !== undefined) rows.push(["Observed DCS value", fmt(+o.observed, 3), unit], ["Difference (observed − expected)", fmt(r.diff, 3), unit], ["Difference, % of AI span", fmt(r.diffPct, 3), "%"],
                                            ["Difference from field value", fmt(r.diffFromField, 3), unit]);
        out.innerHTML = '<div class="out-badges">' + badges + "</div>" + K.gauge(o.I) + '<table class="data out-table"><tbody>' + rows.map(function (x) {
          return '<tr><th scope="row">' + x[0] + '</th><td class="num">' + x[1] + '</td><td class="u">' + x[2] + "</td></tr>"; }).join("") + "</tbody></table>" +
          (r.diagnosis.severity !== "ok" ? '<p class="out-note">' + esc(r.diagnosis.label) + ": check that the host shows the expected alarm or bad-quality status at this current.</p>" : "") +
          '<p class="out-note">This browser exercise models the arithmetic of a loop check. It does not connect to or test any real equipment.</p>';
      } catch (e) { out.innerHTML = '<div class="out-error" role="alert"><b>Check the inputs.</b> ' + esc(e.userError ? e.message : "Unexpected error.") + "</div>"; }
    }
    lc.addEventListener("input", run);
    Array.prototype.forEach.call(lc.querySelectorAll("[data-inject]"), function (b) {
      b.addEventListener("click", function () { lc.elements.I.value = b.getAttribute("data-inject"); lc.elements.obs.value = ""; run(); });
    });
    lc.querySelector("[data-expected]").addEventListener("click", function () {
      try { var r = X.loopCheck({ I: num(lc, "I"), txLrv: num(lc, "txLrv"), txUrv: num(lc, "txUrv"), aiLrv: num(lc, "aiLrv"), aiUrv: num(lc, "aiUrv"), tolPct: num(lc, "tol") }); lc.elements.obs.value = +r.dcsExpected.toFixed(4); run(); } catch (e) { run(); }
    });
    run();
  }

  /* ======================= troubleshooting exercises ======================= */
  var tsEl = document.getElementById("ts-list");
  if (tsEl && L) {
    var lv = L.solve(L.examples.lowVoltage());                          // 9 bar commanded, under-voltage
    var load = (function () { var c = L.examples.correct(); c.components.push({ id: "bar", type: "iso", x: 300, y: 500, params: { Vdrop: 0.9, R: 340 } }, { id: "ind", type: "res", x: 500, y: 500, params: { tag: "loop indicator", R: 250, W: 0.25 } }, { id: "cb", type: "cable", x: 600, y: 500, params: { length: 750, ohmPerKm: 40 } });
      c.wires = [{ from: { c: "psu", t: "p" }, to: { c: "bar", t: "p" } }, { from: { c: "bar", t: "n" }, to: { c: "tx", t: "p" } }, { from: { c: "tx", t: "n" }, to: { c: "ind", t: "p" } }, { from: { c: "ind", t: "n" }, to: { c: "cb", t: "p" } }, { from: { c: "cb", t: "n" }, to: { c: "ai", t: "p" } }, { from: { c: "ai", t: "n" }, to: { c: "psu", t: "n" } }];
      c.components.forEach(function (x) { if (x.id === "tx") x.params.pv = 9; }); return L.solve(c); })();
    var fl = X.fitModel(150, 250, 250, "dp", false, 0);
    var mm = X.loopCheck({ I: 12, txLrv: 0, txUrv: 10, aiLrv: 0, aiUrv: 16, tolPct: 0.5, observed: 8 });
    var S = [
      { t: "The PLC reads zero, but the process is running normally", I: 0,
        ev: [["Transmitter local display", "6.2 bar"], ["Loop current at marshalling", "0.00 mA"], ["Voltage at marshalling terminals", "24.0 V"], ["Voltage at transmitter terminals", "0.0 V"]],
        ch: ["The transmitter has failed", "Open circuit in the field cable between marshalling and transmitter", "Wrong AI scaling in the PLC", "The process pressure is really zero"], a: 1, also: [0],
        ex: "Supply voltage is present at the marshalling terminals but not at the transmitter, so the break is between them (cable, junction box or terminal). A failed transmitter would still see 24 V across its terminals. The local display shows the process is not at zero." },
      { t: "Field and DCS disagree on PIT-101", I: 12,
        ev: [["Transmitter range and display", "0–10 bar, 5.00 bar"], ["Loop current", "12.00 mA"], ["DCS indication", fmt(mm.dcsExpected, 2) + " bar"]],
        ch: ["Transmitter calibration error", "AI scaling in the DCS does not match the transmitter range", "Excessive loop resistance", "Ground loop"], a: 1, also: [],
        ex: "12 mA is exactly 50 % of span, matching the field display of 5 bar on 0–10 bar. The DCS shows " + fmt(mm.dcsExpected, 2) + " bar, which is 50 % of a 0–16 bar scaling. Calibration is fine; the host scaling is wrong." },
      { t: "Loop current is 3.6 mA and the DCS shows BAD PV", I: 3.6,
        ev: [["Loop current", "3.60 mA"], ["Transmitter display", "diagnostic message"], ["Signal band (NE43)", X.diagnose(3.6).label]],
        ch: ["The process is below the lower range value", "The transmitter detected a fault and is driving its downscale alarm current", "The loop supply is too high", "Normal operation"], a: 1, also: [],
        ex: "Under NE43, 3.6 mA and below is failure information, not a measurement. Below-range process values saturate near 3.8 mA instead. Read the device diagnostics (local menu or HART) to identify the fault." },
      { t: "High readings are clipped below the field value", I: lv.I,
        ev: [["Transmitter display", "9.00 bar (0–10 bar)"], ["Loop current", fmt(lv.I, 2) + " mA (expected 18.40 mA)"], ["Voltage at transmitter terminals", fmt(lv.txVoltage, 2) + " V (datasheet minimum 12 V)"], ["DCS indication", fmt(lv.readings.ai.pv, 2) + " bar"]],
        ch: ["Insufficient loop voltage: too much series resistance for this supply", "Transmitter span error", "Wrong engineering units", "Process noise"], a: 0, also: [1],
        ex: "The transmitter is left with only its minimum voltage, so it cannot raise the current to the value it wants. Low readings are correct but high readings are clipped. Check the voltage budget: supply, barrier, cable and receiver resistance." },
      { t: "After adding a loop indicator, readings stop rising", I: load.IlimitMA,
        ev: [["Series resistance after the change", fmt(load.Rtotal, 0) + " Ω + 0.9 V barrier drop"], ["Maximum current at 10.5 V transmitter minimum", fmt(load.IlimitMA, 2) + " mA"], ["Highest DCS value seen", fmt(load.readings.ai.pv, 2) + " bar"]],
        ch: ["The new indicator added too much loop load", "The AI channel failed", "Transmitter reversed", "The indicator is open circuit"], a: 0, also: [],
        ex: "Every series device adds voltage drop. With " + fmt(load.Rtotal, 0) + " Ω the loop can only reach about " + fmt(load.IlimitMA, 1) + " mA, so the indication saturates near " + fmt(load.readings.ai.pv, 1) + " bar. Use a higher supply (within the device limits), a lower-burden indicator or remove unnecessary series devices." },
      { t: "Flow reads low, worst at low flow", I: fl.I,
        ev: [["Actual flow (independent check)", "150 m³/h"], ["DP transmitter output", fmt(fl.I, 2) + " mA (" + fmt(fl.dpPct, 1) + " % DP)"], ["DCS indication", fmt(fl.dcsFlow, 1) + " m³/h"]],
        ch: ["Square-root extraction is missing (DP scaled linearly)", "Orifice plate installed backwards", "Wrong density", "Open circuit"], a: 0, also: [1, 2],
        ex: "The transmitter sends differential pressure. Without square-root extraction the DCS shows % DP as % flow: 36 % DP is displayed as 36 % flow (90 m³/h) instead of 60 % (150 m³/h). Apply extraction once, in the transmitter or the DCS. Plate orientation and density also change the reading, but they would not give exactly the square relationship." },
      { t: "No signal after maintenance; meter shows −24 V across the transmitter", I: 0,
        ev: [["Loop current", "0.00 mA"], ["Meter (red on terminal +, black on −)", "−24.0 V"], ["Recent work", "Transmitter replaced"]],
        ch: ["Transmitter wired with reversed polarity", "Supply failed", "Cable shield grounded at both ends", "Wrong AI range"], a: 0, also: [],
        ex: "A negative reading with the meter leads on the marked terminals means the pair is swapped. Two-wire transmitters normally block reverse current, so no loop current flows and the full supply appears across the device." },
      { t: "Valve does not follow the controller output", I: 16,
        ev: [["Controller output (AO)", "16.0 mA → 75 % commanded"], ["Positioner feedback", "52 % (unchanged for 2 minutes)"], ["Instrument air at positioner", "4.0 bar (normal)"], ["Valve after a small step up and down", "jumps in steps"]],
        ch: ["Mechanical sticking (stiction) or high packing friction", "The command signal is lost", "The valve is at its fail position", "Wrong inherent characteristic"], a: 0, also: [],
        ex: "With normal air and a valid command, a stem that moves in jumps and holds a constant deviation points to friction (stiction, packing, actuator sizing). Signal loss or air loss would drive the valve to its fail position instead. The characteristic changes flow, not travel." }
    ];
    tsEl.innerHTML = S.map(function (s, i) {
      return '<article class="ts card"><div class="ts-head"><span class="mod-n">' + (i + 1 < 10 ? "0" : "") + (i + 1) + "</span><h3>" + esc(s.t) + "</h3></div>" +
        '<div class="ts-body"><div>' + K.gauge(s.I) + '<table class="data out-table"><tbody>' + s.ev.map(function (e) { return '<tr><th scope="row">' + esc(e[0]) + '</th><td class="num txt">' + esc(e[1]) + "</td></tr>"; }).join("") + "</tbody></table></div>" +
        '<fieldset class="ts-q"><legend>What is the most likely cause?</legend>' + s.ch.map(function (c, j) {
          return '<label class="ts-opt"><input type="radio" name="ts' + i + '" value="' + j + '"> ' + esc(c) + "</label>"; }).join("") +
        '<button type="button" class="btn sm primary" data-ts="' + i + '">Check answer</button><div class="ts-fb" aria-live="polite"></div></fieldset></div></article>';
    }).join("");
    Array.prototype.forEach.call(tsEl.querySelectorAll("[data-ts]"), function (b) {
      b.addEventListener("click", function () {
        var i = +b.getAttribute("data-ts"), s = S[i], sel = tsEl.querySelector('input[name="ts' + i + '"]:checked'), fb = b.nextElementSibling;
        if (!sel) { fb.innerHTML = K.badge("info", "Choose an answer first"); return; }
        var j = +sel.value, ok = j === s.a, partly = s.also.indexOf(j) >= 0;
        fb.innerHTML = (ok ? K.badge("ok", "Most likely cause") : partly ? K.badge("warn", "Possible, but not the most likely") : K.badge("bad", "Not supported by the evidence")) +
          "<p>" + esc(s.ex) + "</p>" + (ok ? "" : "<p><b>Most likely:</b> " + esc(s.ch[s.a]) + "</p>") +
          '<p class="out-note">Field diagnosis always needs confirmation by measurement, device diagnostics and site procedures.</p>';
      });
    });
  }
})();

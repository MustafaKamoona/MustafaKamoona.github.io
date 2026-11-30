/* Engineering Tools page: form handling and result rendering. Maths lives in engcalc.js. */
(function () {
  "use strict";
  var E = window.EngCalc;
  if (!E) return;
  var NS = "http://www.w3.org/2000/svg";

  function num(form, name) { var el = form.elements[name]; return el ? parseFloat(el.value) : NaN; }
  function val(form, name) { var el = form.elements[name]; return el ? el.value : ""; }
  function fmt(x, d) {
    if (!isFinite(x)) return "—";
    if (d === undefined) {
      var a = Math.abs(x);
      d = a === 0 ? 0 : a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 3 : 4;
    }
    return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function rows(list) {
    return '<table class="data out-table"><tbody>' + list.map(function (r) {
      var txt = /[A-Za-z(]/.test(String(r[1]).replace(/<[^>]+>/g, "")) ? " txt" : "";
      return "<tr><th scope=\"row\">" + r[0] + "</th><td class=\"num" + txt + "\">" + r[1] + "</td><td class=\"u\">" + (r[2] || "") + "</td></tr>";
    }).join("") + "</tbody></table>";
  }
  function badge(kind, text) {
    var icon = kind === "ok" ? "✓" : kind === "warn" ? "!" : "✕";
    return '<span class="status ' + kind + '"><span aria-hidden="true">' + icon + "</span>" + esc(text) + "</span>";
  }
  function show(form, html) { form.parentNode.querySelector(".tool-out").innerHTML = html; }
  function showError(form, err) {
    if (!err.userError) { console.error(err); }
    show(form, '<div class="out-error" role="alert"><b>Check the inputs.</b> ' + esc(err.userError ? err.message : "Unexpected error.") + "</div>");
  }

  /* ---------------- conditional fields */
  function toggle(form, attr, value) {
    Array.prototype.forEach.call(form.querySelectorAll("[" + attr + "]"), function (el) {
      var list = el.getAttribute(attr).split(" ");
      el.hidden = !(list.indexOf("all") >= 0 || list.indexOf(value) >= 0);
    });
  }
  function refreshVisibility(form) {
    var tool = form.getAttribute("data-tool");
    if (tool === "3ph") toggle(form, "data-show", val(form, "mode"));
    if (tool === "pi") {
      toggle(form, "data-plant", val(form, "plant"));
      toggle(form, "data-gains", val(form, "gains"));
      toggle(form, "data-mode", val(form, "mode"));
    }
    if (tool === "pu") {
      var sys = val(form, "system"), sel = form.elements.qty;
      Array.prototype.forEach.call(sel.options, function (o) {
        var s = o.getAttribute("data-sys"); o.hidden = !!s && s !== sys; o.disabled = o.hidden;
      });
      if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) sel.value = "Z";
      var units = { Z: "Ω", I: "A", V_LL: "kV", V_LN: "kV", V: "kV", S: "MVA" };
      var u = form.querySelector('[data-unit-for="value"]');
      if (u) u.textContent = val(form, "dir") === "toPu" ? units[sel.value] : "pu";
    }
  }

  /* ---------------- Tool 1 */
  function run3ph(f) {
    var r = E.threePhase(val(f, "mode"), { V: num(f, "V"), I: num(f, "I"), P: num(f, "P"), Q: num(f, "Q"), S: num(f, "S"),
      pf: num(f, "pf"), character: val(f, "character") });
    show(f, rows([
      ["Apparent power S", fmt(r.S), "kVA"], ["Active power P", fmt(r.P), "kW"], ["Reactive power Q", fmt(r.Q), "kvar"],
      ["Power factor", fmt(r.pf, 4), r.character], ["Phase angle φ", fmt(r.phiDeg, 2), "°"],
      ["Line current I<sub>L</sub>", fmt(r.I), "A"], ["Phase voltage V<sub>LN</sub>", fmt(r.VLN), "V"],
      ["Apparent power per phase", fmt(r.Sphase), "kVA"]
    ]) + '<p class="out-note">Load convention: Q &gt; 0 absorbed (lagging), Q &lt; 0 supplied (leading).</p>');
  }

  /* ---------------- Tool 2 */
  function runPu(f) {
    var sys = val(f, "system"), b = E.puBases(sys, num(f, "Sbase"), num(f, "Vbase"));
    var list = [["Base power S<sub>base</sub>", fmt(b.Sbase), "MVA"],
      [sys === "3ph" ? "Base voltage (line-to-line)" : "Base voltage", fmt(b.Vbase), "kV"]];
    if (sys === "3ph") list.push(["Base voltage (phase-to-neutral)", fmt(b.VbaseLN), "kV"]);
    list.push(["Base current I<sub>base</sub>", fmt(b.Ibase), "A"], ["Base impedance Z<sub>base</sub>", fmt(b.Zbase), "Ω"]);
    var q = val(f, "qty"), dir = val(f, "dir"), v = num(f, "value");
    var units = { Z: "Ω", I: "A", V_LL: "kV", V_LN: "kV", V: "kV", S: "MVA" };
    var conv = E.puConvert(b, q, v, dir);
    var label = f.elements.qty.selectedOptions[0].textContent.replace(/\s*\(.*\)$/, "");
    var html = "<h3>Base quantities</h3>" + rows(list) + "<h3>Conversion</h3>" +
      rows([[label + (dir === "toPu" ? " (" + fmt(v) + " " + units[q] + ")" : " (" + fmt(v, 4) + " pu)"),
             dir === "toPu" ? fmt(conv, 4) : fmt(conv), dir === "toPu" ? "pu" : units[q]]]);
    var zold = num(f, "zold"), sold = num(f, "sold"), vold = num(f, "vold");
    if (isFinite(zold) && isFinite(sold) && isFinite(vold)) {
      var zn = E.puChangeBase(zold, sold, vold, b.Sbase, b.Vbase);
      html += "<h3>Change of base</h3>" + rows([["Z<sub>pu</sub> on " + fmt(b.Sbase) + " MVA, " + fmt(b.Vbase) + " kV", fmt(zn, 5), "pu"]]);
    }
    show(f, html);
  }

  /* ---------------- Tool 3 */
  function bandSvg(r, lo, hi) {
    var min = Math.min(lo - 0.05, r.pu - 0.02), max = Math.max(hi + 0.05, r.pu + 0.02);
    var x = function (v) { return 8 + (v - min) / (max - min) * 284; };
    return '<svg class="band" viewBox="0 0 300 44" role="img" aria-label="Per-unit value ' + fmt(r.pu, 4) + ' against the band ' + lo + ' to ' + hi + '">' +
      '<rect x="8" y="16" width="284" height="10" rx="5" class="band-track"/>' +
      '<rect x="' + x(lo) + '" y="16" width="' + (x(hi) - x(lo)) + '" height="10" class="band-ok"/>' +
      '<line x1="' + x(1) + '" x2="' + x(1) + '" y1="12" y2="30" class="band-nom"/>' +
      '<circle cx="' + x(r.pu) + '" cy="21" r="6" class="band-dot ' + r.status + '"/>' +
      '<text x="' + x(lo) + '" y="42" text-anchor="middle">' + lo + '</text><text x="' + x(hi) + '" y="42" text-anchor="middle">' + hi + '</text>' +
      '<text x="' + x(1) + '" y="9" text-anchor="middle">1.0</text></svg>';
  }
  function vcBlock(title, nom, meas, lo, hi, kind) {
    var r = E.compliance(nom, meas, lo, hi);
    var b = r.status === "within" ? badge("ok", "Within limits") : badge("bad", r.status === "below" ? "Below lower limit" : "Above upper limit");
    var note = r.bandContainsNominal ? "" : '<p class="out-note">Note: the band does not contain 1.0 pu.</p>';
    return '<div class="vc-block"><h3>' + title + " " + b + "</h3>" + bandSvg(r, lo, hi) + rows([
      ["Per-unit value", fmt(r.pu, 4), "pu"], ["Deviation from nominal", (r.deviationPct >= 0 ? "+" : "") + fmt(r.deviationPct, 2), "%"],
      [r.status === "within" ? "Margin to nearest (" + r.nearestLimit + ") limit" : "Violation of " + (r.status === "below" ? "lower" : "upper") + " limit",
        fmt(Math.abs(r.marginPu), 4) + " pu", fmt(Math.abs(r.marginV), 1) + " V"],
      ["Basis", kind, ""]
    ]) + note + "</div>";
  }
  function runVc(f) {
    var html = "", errs = [];
    try { html += vcBlock("AC", num(f, "acNom"), num(f, "acMeas"), num(f, "acLo"), num(f, "acHi"), "RMS, same basis as nominal"); }
    catch (e) { if (!e.userError) throw e; errs.push("AC: " + e.message); }
    try { html += vcBlock("DC", num(f, "dcNom"), num(f, "dcMeas"), num(f, "dcLo"), num(f, "dcHi"), "average, same basis as nominal"); }
    catch (e) { if (!e.userError) throw e; errs.push("DC: " + e.message); }
    if (errs.length) html += '<div class="out-error" role="alert">' + errs.map(esc).join("<br>") + "</div>";
    show(f, html);
  }

  /* ---------------- Tool 4 */
  function pqSvg(r, Sr, P, Q) {
    var R = 120, cx = 150, cy = 140, k = R / Sr, lim = Math.max(Sr, r.S) * 1.1 * k;
    var px = cx + P * k, py = cy - Q * k;
    return '<svg class="pq" viewBox="0 0 300 280" role="img" aria-label="P–Q capability circle with the operating point">' +
      '<line x1="' + (cx - lim) + '" x2="' + (cx + lim) + '" y1="' + cy + '" y2="' + cy + '" class="ax"/>' +
      '<line x1="' + cx + '" x2="' + cx + '" y1="' + (cy - lim) + '" y2="' + (cy + lim) + '" class="ax"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" class="cap"/>' +
      '<line x1="' + cx + '" y1="' + cy + '" x2="' + px + '" y2="' + py + '" class="vec"/>' +
      '<circle cx="' + px + '" cy="' + py + '" r="6" class="op ' + (r.withinRating ? "ok" : "bad") + '"/>' +
      '<text x="' + (cx + lim - 2) + '" y="' + (cy - 6) + '" text-anchor="end">P (DC→AC)</text>' +
      '<text x="' + (cx + 6) + '" y="' + (cy - lim + 12) + '">Q (inj.)</text>' +
      '<text x="' + (cx + R * 0.72) + '" y="' + (cy + R * 0.72 + 14) + '">S = ' + fmt(Sr) + ' kVA</text></svg>';
  }
  function runConv(f) {
    var x = { Srated: num(f, "Srated"), VLL: num(f, "VLL"), P: num(f, "P"), Q: num(f, "Q"), Vdc: num(f, "Vdc"), eta: num(f, "eta") / 100 };
    var r = E.converter(x);
    var cap = r.withinRating ? badge("ok", "Within apparent-power rating (" + fmt(r.loading * 100, 1) + " %)") :
      badge("bad", "Exceeds rating (" + fmt(r.loading * 100, 1) + " %)");
    var mod = x.Vdc >= r.VdcMinSPWM ? badge("ok", "V_dc allows linear SPWM") :
      x.Vdc >= r.VdcMinSVPWM ? badge("warn", "Linear only with SVPWM / 3rd-harmonic injection") : badge("bad", "V_dc too low for linear modulation");
    show(f, '<div class="out-badges">' + cap + mod + "</div>" + '<div class="conv-out">' + pqSvg(r, x.Srated, x.P, x.Q) + rows([
      ["Power-flow direction", r.direction, ""], ["Apparent power S", fmt(r.S), "kVA"], ["Power factor", fmt(r.pf, 4), ""],
      ["AC line current", fmt(r.Iac), "A"], ["Rated AC current", fmt(r.Irated), "A"],
      ["Max |P| at this Q", fmt(r.PmaxAtQ), "kW"], ["Max |Q| at this P", fmt(r.QmaxAtP), "kvar"],
      ["DC-side power P<sub>dc</sub>", fmt(r.Pdc), "kW"], ["DC current I<sub>dc</sub>", fmt(r.Idc), "A"], ["Losses (lumped η)", fmt(r.losses), "kW"],
      ["Min V<sub>dc</sub>, SPWM", fmt(r.VdcMinSPWM, 1), "V"], ["Min V<sub>dc</sub>, SVPWM", fmt(r.VdcMinSVPWM, 1), "V"]
    ]) + "</div>" + '<p class="out-note">P<sub>dc</sub> &gt; 0: drawn from the DC bus; &lt; 0: delivered to it.</p>');
  }

  /* ---------------- Tool 5 */
  function stepSvg(s, unitT, tScale) {
    var W = 520, H = 230, m = { l: 44, r: 10, t: 12, b: 34 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    var tEnd = s.t[s.t.length - 1], ymax = Math.max(1.2, Math.min(3, Math.max.apply(null, s.y) * 1.08)), ymin = Math.max(-1, Math.min(0, Math.min.apply(null, s.y)));
    var X = function (t) { return m.l + t / tEnd * iw; }, Y = function (v) { return m.t + (ymax - Math.max(ymin, Math.min(ymax, v))) / (ymax - ymin) * ih; };
    var step = Math.max(1, Math.floor(s.t.length / 600)), d = "";
    for (var i = 0; i < s.t.length; i += step) d += (i ? "L" : "M") + X(s.t[i]).toFixed(1) + "," + Y(s.y[i]).toFixed(1);
    var g = "", ticks = 4;
    for (var k = 0; k <= ticks; k++) {
      var yv = ymin + (ymax - ymin) * k / ticks, yy = Y(yv);
      g += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + yy + '" y2="' + yy + '" class="gridline"/><text x="' + (m.l - 6) + '" y="' + (yy + 4) + '" text-anchor="end">' + fmt(yv, 2) + "</text>";
      var tv = tEnd * k / ticks;
      g += '<text x="' + X(tv) + '" y="' + (H - 14) + '" text-anchor="middle">' + fmt(tv * tScale, tv * tScale < 10 ? 2 : 1) + "</text>";
    }
    return '<svg class="stepplot" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Closed-loop unit-step response">' + g +
      '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(1) + '" y2="' + Y(1) + '" class="ref"/>' +
      '<path d="' + d + '" class="resp"/><text x="' + (m.l + iw / 2) + '" y="' + (H - 1) + '" text-anchor="middle">time (' + unitT + ')</text></svg>';
  }
  function poleText(p, discrete) {
    var s = fmt(p.re, 4) + (Math.abs(p.im) > 0 ? (p.im > 0 ? " + j" : " − j") + fmt(Math.abs(p.im), 4) : "");
    return discrete ? s + " (|z| = " + fmt(E.cabs(p), 4) + ")" : s;
  }
  function runPi(f) {
    var plant = val(f, "plant"), K, tau, desc;
    if (plant === "rl") {
      var R = num(f, "R"), L = num(f, "L") / 1000, pl = E.rlPlant(R, L);
      K = pl.K; tau = pl.tau; desc = "G(s) = 1 / (" + fmt(R) + " + " + fmt(L * 1000) + "·10⁻³ s)";
    } else {
      K = num(f, "K"); tau = num(f, "tau") / 1000; desc = "G(s) = " + fmt(K) + " / (" + fmt(tau * 1000) + "·10⁻³ s + 1)";
    }
    var Kp, Ki;
    if (val(f, "gains") === "design") { var d = E.piDesign(K, tau, num(f, "Tcl") / 1000); Kp = d.Kp; Ki = d.Ki; }
    else { Kp = num(f, "Kp"); Ki = num(f, "Ki"); }
    var mode = val(f, "mode"), o = { K: K, tau: tau, Kp: Kp, Ki: Ki, mode: mode, Ts: num(f, "Ts") / 1e6, delay: parseInt(val(f, "delay"), 10) };
    var a = E.piAnalyse(o);
    var slow;
    if (mode === "continuous") {
      slow = Math.min.apply(null, a.poles.map(function (p) { return Math.abs(p.re); }));
    } else {
      slow = -Math.log(Math.max(1e-9, Math.min(0.999999, a.maxPoleMag))) / o.Ts;
    }
    var tEnd = a.stable ? Math.min(Math.max(6 / slow, 5 * o.Ts || 0), 200 * tau) : Math.max(60 * (o.Ts || tau / 50), 2 * tau);
    if (mode === "discrete") tEnd = Math.min(tEnd, 20000 * o.Ts);
    var s = E.piStep(o, tEnd, 3000), m = s.metrics;
    if (a.stable && isFinite(m.settlingTime) && m.settlingTime > 0) {
      // plot window: about 1.6x the settling time (metrics are kept from the long run)
      var tPlot = Math.max(1.6 * m.settlingTime, mode === "discrete" ? 30 * o.Ts : 0);
      if (tPlot < tEnd) { var m0 = m; s = E.piStep(o, tPlot, 3000); s.metrics = m0; m = m0; tEnd = tPlot; }
    }
    var tScale = tEnd < 1 ? 1000 : 1, unitT = tScale === 1000 ? "ms" : "s";
    var verdict = a.stable ? badge("ok", "Stable for this model") : badge("bad", "Unstable for this model");
    var list = [["Plant", desc, ""], ["K, τ", fmt(K, 4) + ", " + fmt(tau * 1000, 4), "–, ms"],
      ["K<sub>p</sub>", fmt(Kp, 4), ""], ["K<sub>i</sub>", fmt(Ki, 4), "1/s"],
      ["Controller", mode === "continuous" ? "C(s) = K<sub>p</sub> + K<sub>i</sub>/s" : "C(z) = ((K<sub>p</sub> + K<sub>i</sub>T<sub>s</sub>)z − K<sub>p</sub>)/(z − 1)", ""]];
    if (mode === "discrete") list.push(["T<sub>s</sub>, delay", fmt(o.Ts * 1e6, 1) + " µs, " + o.delay + " sample", ""]);
    list.push(["Closed-loop poles", a.poles.map(function (p) { return poleText(p, mode === "discrete"); }).join("<br>"), mode === "continuous" ? "1/s" : "z-plane"]);
    if (mode === "continuous" && a.zeta !== undefined) list.push(["ω<sub>n</sub>, ζ (char. polynomial)", fmt(a.wn, 2) + " rad/s, " + fmt(a.zeta, 3), ""]);
    if (a.stable) {
      list.push(["Overshoot", fmt(m.overshootPct, 2), "%"], ["Rise time 10–90 %", fmt(m.riseTime * tScale, 3), unitT],
        ["Settling time (±2 %)", fmt(m.settlingTime * tScale, 3), unitT], ["Peak control effort u", fmt(m.uPeak, 3), "plant input units"]);
    }
    var note = mode === "continuous" && Kp > 0 && Ki > 0 ?
      '<p class="out-note">For this ideal continuous model any positive K<sub>p</sub>, K<sub>i</sub> give stable poles; sampling, delay and saturation can change that. Compare the discrete model.</p>' : "";
    show(f, '<div class="out-badges">' + verdict + "</div>" + stepSvg(s, unitT, tScale) +
      '<p class="legend-inline"><i class="k resp"></i>output y(t) <i class="k ref"></i>reference</p>' + rows(list) + note);
  }

  var RUN = { "3ph": run3ph, pu: runPu, vc: runVc, conv: runConv, pi: runPi };
  var EXAMPLES = {
    "3ph": { mode: "VIpf", V: 400, I: 100, pf: 0.8, character: "lag" },
    pu: { system: "3ph", Sbase: 100, Vbase: 132, qty: "Z", dir: "toPu", value: 34.848, zold: 0.1, sold: 50, vold: 132 },
    vc: { acNom: 400, acMeas: 372, acLo: 0.95, acHi: 1.05, dcNom: 800, dcMeas: 830, dcLo: 0.95, dcHi: 1.05 },
    conv: { Srated: 100, VLL: 400, P: 80, Q: 30, Vdc: 800, eta: 97 },
    pi: { plant: "rl", R: 0.5, L: 5, gains: "design", Tcl: 1, mode: "discrete", Ts: 100, delay: "1" }
  };

  Array.prototype.forEach.call(document.querySelectorAll("form.tool-form"), function (form) {
    var tool = form.getAttribute("data-tool");
    function go() { try { RUN[tool](form); } catch (e) { showError(form, e); } }
    form.addEventListener("submit", function (e) { e.preventDefault(); go(); });
    form.addEventListener("change", function () { refreshVisibility(form); });
    form.addEventListener("reset", function () {
      setTimeout(function () { refreshVisibility(form); show(form, '<div class="out-empty">Enter values and press <b>Calculate</b>.</div>'); }, 0);
    });
    var ex = form.querySelector("[data-example]");
    if (ex) ex.addEventListener("click", function () {
      var v = EXAMPLES[tool];
      Object.keys(v).forEach(function (k) { if (form.elements[k]) form.elements[k].value = v[k]; });
      refreshVisibility(form); go();
    });
    refreshVisibility(form);
    go();
  });
})();

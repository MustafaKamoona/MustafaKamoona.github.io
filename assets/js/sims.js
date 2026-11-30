/* Interactive instrument simulators (PIT, TIT, FIT, LIT, control valve, PLC/DCS AI).
   Electrical behaviour comes from the tested loop solver (loopsim.js); process physics from instcalc.js.
   Animations are conceptual (they show that something moves or flows); all numbers come from the models. */
(function () {
  "use strict";
  var X = window.InstCalc, L = window.LoopSim, K = window.LabKit;
  if (!X || !L || !K) return;
  var fmt = K.fmt, esc = K.esc, D = K.D;

  /* ---------------- form helpers ---------------- */
  function field(f) {
    var id = f.sim + "-" + f.name, lab = '<span class="flabel">' + f.label + (f.unit ? ' <span class="unit">' + f.unit + "</span>" : "") + "</span>";
    if (f.type === "range")
      return '<div class="field range-field"><label for="' + id + '">' + lab + '</label><div class="range-row"><input id="' + id + '" name="' + f.name + '" type="range" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" value="' + f.value + '"><input name="' + f.name + '_n" type="number" step="any" value="' + f.value + '" aria-label="' + esc(f.label.replace(/<[^>]+>/g, "")) + ' (number)"></div></div>';
    if (f.type === "select")
      return '<label class="field" for="' + id + '">' + lab + '<select id="' + id + '" name="' + f.name + '">' + f.options.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === f.value ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>";
    if (f.type === "check")
      return '<label class="check"><input type="checkbox" name="' + f.name + '"' + (f.value ? " checked" : "") + "> " + f.label + "</label>";
    return '<label class="field" for="' + id + '">' + lab + '<input id="' + id + '" name="' + f.name + '" type="number" step="any" value="' + f.value + '"></label>';
  }
  function read(form, name) {
    var el = form.elements[name]; if (!el) return undefined;
    if (el.type === "checkbox") return el.checked;
    if (el.tagName === "SELECT") return el.value;
    return parseFloat(el.value);
  }
  var FAULTS = [["none", "No fault"], ["open", "Open loop (broken wire)"], ["lowV", "Low supply voltage (12 V)"], ["highR", "Excessive loop resistance (+800 Ω)"],
                ["alarmLow", "Transmitter low alarm (3.6 mA)"], ["alarmHigh", "Transmitter high alarm (21 mA)"], ["badRange", "Invalid range (LRV = URV)"]];

  /* ---------------- shared loop: supply → transmitter → series R → AI → supply ---------------- */
  function loopFor(st) {
    var V = st.fault === "lowV" ? 12 : st.V, txp = Object.assign({}, L.variant(st.kind).tx, st.tx), aip = Object.assign({}, L.variant(st.kind).ai, st.ai);
    if (st.fault === "alarmLow") txp.alarm = "low"; if (st.fault === "alarmHigh") txp.alarm = "high";
    if (st.fault === "badRange") txp.urv = txp.lrv;
    var c = { format: L.FORMAT, version: L.VERSION, components: [
      { id: "psu", type: "psu", x: 10, y: 10, params: { tag: "PSU", V: V } }, { id: "tx", type: "tx", x: 200, y: 10, params: txp },
      { id: "r", type: "res", x: 400, y: 10, params: { tag: "Loop R", R: st.fault === "highR" ? 800 + st.Rcable : Math.max(0, st.Rcable), W: 5 } },
      { id: "ai", type: "ai", x: 600, y: 10, params: aip } ],
      wires: [{ from: { c: "psu", t: "p" }, to: { c: "tx", t: "p" } }, { from: { c: "r", t: "n" }, to: { c: "ai", t: "p" } }, { from: { c: "ai", t: "n" }, to: { c: "psu", t: "n" } }] };
    if (st.fault !== "open") c.wires.push({ from: { c: "tx", t: "n" }, to: { c: "r", t: "p" } });
    try { return { res: L.solve(c), V: V }; }
    catch (e) { return { error: e.userError ? e.message : "Invalid configuration.", V: V }; }
  }
  function loopReadouts(st, lp) {
    if (lp.error) return { I: 0, aiV: 0, plc: NaN, txV: NaN, status: "bad", msg: lp.error, codes: [] };
    var r = lp.res, ai = r.readings.ai || {}, codes = r.messages.map(function (m) { return m.code; });
    var important = r.messages.filter(function (m) { return m.level === "error" || m.level === "warning"; });
    return { I: r.I, aiV: ai.V || 0, plc: ai.pv, txV: r.txVoltage, status: r.status === "error" ? "bad" : r.status === "warning" ? "warn" : "ok",
             msg: important.length ? important[0].text : "Loop healthy: current reaches the AI and the transmitter has enough voltage.", codes: codes, diag: ai.diagnosis, all: important };
  }
  function wiring(x1, y1, live, I, V, plcText, unit, aiAlarm, sys, aiTag) {
    // transmitter cable to marshalling, supply and AI card (right side of the scene)
    return D.wire("M" + x1 + "," + y1 + " H560 V70 H590", live, I) + D.wire("M" + x1 + "," + (y1 + 10) + " H545 V215 H590", live, I) +
      '<text x="548" y="' + (y1 - 6) + '" class="sc-s">4–20 mA</text>' +
      D.psu(590, 40, V, V > 0) + D.aiCard(590, 190, sys || "PLC", aiTag || "AI-01", plcText, unit, aiAlarm) +
      '<path d="M636,104 V190" class="sig-wire"/><text x="642" y="150" class="sc-s">loop</text>';
  }
  function sceneSvg(inner, label) {
    return '<svg class="sim-scene" viewBox="0 0 720 320" role="img" aria-label="' + esc(label) + '">' + inner + "</svg>";
  }

  /* ---------------- device definitions ---------------- */
  var DEV = {};
  DEV.pit = {
    title: "PIT-101 pressure loop", trendUnit: "bar",
    fields: [
      { name: "pv", label: "Process pressure", unit: "bar g", type: "range", min: -1, max: 12, step: 0.05, value: 5 },
      { name: "lrv", label: "LRV", unit: "bar", value: 0 }, { name: "urv", label: "URV", unit: "bar", value: 10 },
      { name: "V", label: "Supply", unit: "V DC", value: 24 }, { name: "Rcable", label: "Cable round-trip R", unit: "Ω", value: 40 },
      { name: "fault", label: "Fault injection", type: "select", options: FAULTS, value: "none" }],
    state: function (f) { return { kind: "P", pv: read(f, "pv"), V: read(f, "V"), Rcable: read(f, "Rcable"), fault: read(f, "fault"),
      tx: { tag: "PIT-101", lrv: read(f, "lrv"), urv: read(f, "urv"), unit: "bar", pv: read(f, "pv") }, ai: { tag: "AI-01", lrv: read(f, "lrv"), urv: read(f, "urv"), unit: "bar" } }; },
    scene: function (st, o) {
      var live = o.I > 0.5 && !K.reduced, lcd = st.fault === "alarmLow" || st.fault === "alarmHigh" ? "FAIL" : fmt(st.pv, 2);
      return sceneSvg('<rect x="30" y="150" width="190" height="130" rx="40" class="vessel"/><text x="125" y="205" text-anchor="middle" class="sc-t">Separator V-101</text>' +
        '<text x="125" y="228" text-anchor="middle" class="sc-v">' + fmt(st.pv, 2) + ' bar g</text>' +
        '<path d="M190,150 V95 H275" class="impulse"/><rect x="226" y="88" width="14" height="14" class="valve-iso"/><text x="200" y="84" class="sc-s">root valve</text>' +
        D.transmitter(340, 70, "PIT-101", lcd) + wiring(386, 60, live, o.I, o.V, o.plcText, "bar", o.alarm, "PLC", "AI-01"),
        "Pressure transmitter PIT-101 on a separator, wired to a 24 V supply and a PLC analog input; process " + fmt(st.pv, 2) + " bar, loop " + fmt(o.I, 2) + " mA, PLC shows " + o.plcText);
    },
    extra: function () { return []; },
    truePv: function (st) { return st.pv; }
  };
  DEV.tit = {
    title: "TIT-201 temperature loop (Pt100)", trendUnit: "°C",
    fields: [
      { name: "pv", label: "Process temperature", unit: "°C", type: "range", min: -60, max: 170, step: 0.5, value: 60 },
      { name: "lrv", label: "LRV", unit: "°C", value: -50 }, { name: "urv", label: "URV", unit: "°C", value: 150 },
      { name: "V", label: "Supply", unit: "V DC", value: 24 }, { name: "Rcable", label: "Cable round-trip R", unit: "Ω", value: 40 },
      { name: "fault", label: "Fault injection", type: "select", options: FAULTS.concat([["rtdOpen", "RTD sensor open (upscale burnout, 21 mA)"]]), value: "none" }],
    state: function (f) { var fault = read(f, "fault"); return { kind: "T", pv: read(f, "pv"), V: read(f, "V"), Rcable: read(f, "Rcable"), fault: fault === "rtdOpen" ? "alarmHigh" : fault, rtdOpen: fault === "rtdOpen",
      tx: { tag: "TIT-201", lrv: read(f, "lrv"), urv: read(f, "urv"), unit: "°C", pv: read(f, "pv") }, ai: { tag: "AI-02", system: "DCS", lrv: read(f, "lrv"), urv: read(f, "urv"), unit: "°C" } }; },
    scene: function (st, o) {
      var live = o.I > 0.5 && !K.reduced, R = st.pv >= -200 && st.pv <= 850 ? X.rtdResistance(st.pv) : NaN, hot = Math.max(0, Math.min(1, (st.pv + 60) / 230));
      var lcd = st.fault === "alarmLow" || st.fault === "alarmHigh" ? "FAIL" : fmt(st.pv, 1);
      return sceneSvg(D.pipe(20, 250, 480, 56, "hot") + '<rect x="20" y="222" width="460" height="56" class="pipe-heat" style="opacity:' + (0.15 + 0.6 * hot).toFixed(2) + '"/>' +
        '<text x="60" y="300" class="sc-s">process line · ' + fmt(st.pv, 1) + ' °C</text>' +
        '<rect x="232" y="150" width="16" height="118" rx="6" class="thermowell"/><rect x="236" y="232" width="8" height="30" rx="3" class="rtd-el' + (st.rtdOpen ? " broken" : "") + '"/>' +
        '<text x="256" y="250" class="sc-s">Pt100: ' + (st.rtdOpen ? "open circuit" : fmt(R, 2) + " Ω") + "</text>" +
        '<path d="M240,150 V110" class="dv-neck"/>' + D.transmitter(240, 80, "TIT-201", lcd) +
        '<text x="290" y="135" class="sc-s">3-wire RTD connection</text>' + wiring(286, 70, live, o.I, o.V, o.plcText, "°C", o.alarm, "DCS", "AI-02"),
        "Temperature transmitter TIT-201 with a Pt100 in a thermowell; process " + fmt(st.pv, 1) + " °C, RTD " + fmt(R, 2) + " ohm, loop " + fmt(o.I, 2) + " mA, DCS shows " + o.plcText);
    },
    extra: function (st) { var R = st.pv >= -200 && st.pv <= 850 ? X.rtdResistance(st.pv) : NaN; return [["Pt100 resistance (IEC 60751)", st.rtdOpen ? "open" : fmt(R, 3), "Ω"]]; },
    truePv: function (st) { return st.pv; }
  };
  DEV.fit = {
    title: "FIT-301 DP flow loop", trendUnit: "m³/h",
    fields: [
      { name: "pv", label: "Actual flow", unit: "m³/h", type: "range", min: 0, max: 280, step: 1, value: 150 },
      { name: "qMax", label: "Flow at full-scale DP", unit: "m³/h", value: 250 }, { name: "dpMax", label: "Full-scale DP", unit: "mbar", value: 250 },
      { name: "out", label: "Transmitter output", type: "select", options: [["dp", "Differential pressure (linear in DP)"], ["sqrt", "Square-root extracted (linear in flow)"]], value: "dp" },
      { name: "extract", label: "DCS applies square-root extraction", type: "check", value: true },
      { name: "V", label: "Supply", unit: "V DC", value: 24 }, { name: "Rcable", label: "Cable round-trip R", unit: "Ω", value: 40 },
      { name: "fault", label: "Fault injection", type: "select", options: FAULTS, value: "none" }],
    state: function (f) { var qMax = read(f, "qMax"); return { kind: "F", pv: read(f, "pv"), qMax: qMax, dpMax: read(f, "dpMax"), out: read(f, "out"), extract: read(f, "extract"),
      V: read(f, "V"), Rcable: read(f, "Rcable"), fault: read(f, "fault"),
      tx: { tag: "FIT-301", lrv: 0, urv: qMax, unit: "m³/h", pv: read(f, "pv"), output: read(f, "out") === "dp" ? "dp" : "linear" },
      ai: { tag: "AI-03", system: "DCS", lrv: 0, urv: qMax, unit: "m³/h", extract: read(f, "extract") } }; },
    scene: function (st, o) {
      var live = o.I > 0.5 && !K.reduced, dp = st.dpMax * Math.pow(Math.max(0, st.pv) / st.qMax, 2), speed = K.reduced ? 0 : st.pv / 25;
      var lcd = st.fault === "alarmLow" || st.fault === "alarmHigh" ? "FAIL" : fmt(st.out === "dp" ? dp : st.pv, st.out === "dp" ? 1 : 0);
      return sceneSvg(D.pipe(20, 120, 480, 54) + D.flowDots(20, 120, 480, 54, speed, "fd-fit") +
        '<rect x="246" y="86" width="8" height="68" class="orifice"/><text x="214" y="80" class="sc-s">orifice FE-301</text>' +
        '<path d="M228,147 V238" class="impulse"/><path d="M266,147 V238" class="impulse"/>' +
        '<text x="200" y="196" class="sc-s">HP</text><text x="274" y="196" class="sc-s">LP</text>' +
        D.transmitter(250, 190, "FIT-301", lcd, { dp: true }) +
        '<text x="60" y="80" class="sc-v">' + fmt(st.pv, 0) + ' m³/h →</text><text x="320" y="292" class="sc-s">ΔP = ' + fmt(dp, 1) + ' mbar</text>' +
        wiring(296, 180, live, o.I, o.V, o.plcText, "m³/h", o.alarm, "DCS", "AI-03"),
        "DP flow measurement with orifice plate and transmitter FIT-301; actual flow " + fmt(st.pv, 0) + " cubic metres per hour, DP " + fmt(dp, 1) + " mbar, DCS shows " + o.plcText);
    },
    extra: function (st) {
      var dp = st.dpMax * Math.pow(Math.max(0, st.pv) / st.qMax, 2), m = X.fitModel(Math.max(0, st.pv), st.qMax, st.dpMax, st.out, st.extract, 0);
      var rows = [["Differential pressure", fmt(dp, 2), "mbar"], ["DP as % of full scale", fmt(dp / st.dpMax * 100, 1), "%"], ["Flow as % of full scale", fmt(st.pv / st.qMax * 100, 1), "%"]];
      if (!m.configOk) rows.push(["Configuration", m.issue === "missing" ? "√ extraction missing" : "√ extracted twice", ""]);
      return rows;
    },
    truePv: function (st) { return st.pv; }
  };
  DEV.lit = {
    title: "LIT-401 hydrostatic level loop", trendUnit: "m",
    fields: [
      { name: "pv", label: "Actual level", unit: "m", type: "range", min: 0, max: 5, step: 0.01, value: 2.5 },
      { name: "hMax", label: "Calibrated range (0 → max)", unit: "m", value: 5 },
      { name: "rhoA", label: "Actual liquid density", unit: "kg/m³", value: 1000 }, { name: "rhoC", label: "Density used for calibration", unit: "kg/m³", value: 1000 },
      { name: "radar", label: "Show radar level concept for comparison", type: "check", value: false },
      { name: "V", label: "Supply", unit: "V DC", value: 24 }, { name: "Rcable", label: "Cable round-trip R", unit: "Ω", value: 40 },
      { name: "fault", label: "Fault injection", type: "select", options: FAULTS, value: "none" }],
    state: function (f) {
      var hMax = read(f, "hMax"), h = read(f, "pv"), m = X.litModel(h, hMax, read(f, "rhoA"), read(f, "rhoC"));
      return { kind: "L", pv: h, hMax: hMax, rhoA: read(f, "rhoA"), rhoC: read(f, "rhoC"), radar: read(f, "radar"), model: m, V: read(f, "V"), Rcable: read(f, "Rcable"), fault: read(f, "fault"),
        tx: { tag: "LIT-401", lrv: 0, urv: hMax, unit: "m", pv: m.indicated }, ai: { tag: "AI-04", lrv: 0, urv: hMax, unit: "m" } };
    },
    scene: function (st, o) {
      var live = o.I > 0.5 && !K.reduced, top = 40, H = 240, frac = Math.max(0, Math.min(1, st.pv / st.hMax)), y = top + H * (1 - frac);
      var lcd = st.fault === "alarmLow" || st.fault === "alarmHigh" ? "FAIL" : fmt(st.model.indicated, 2);
      var radar = st.radar ? '<path d="M120,22 l-12,16 h24 z" class="radar"/><path d="M120,40 V' + y + '" class="radar-beam"/>' +
        '<text x="134" y="' + ((40 + y) / 2) + '" class="sc-s">distance ' + fmt(st.hMax - st.pv, 2) + ' m (concept)</text>' : "";
      return sceneSvg('<rect x="40" y="' + top + '" width="160" height="' + H + '" rx="10" class="tank"/>' +
        '<rect x="42" y="' + y + '" width="156" height="' + (top + H - y - 2) + '" class="liquid"/><text x="120" y="' + Math.min(top + H - 10, y + 22) + '" text-anchor="middle" class="sc-v">' + fmt(st.pv, 2) + ' m</text>' +
        '<path d="M60,' + top + ' v-14 h10" class="impulse"/><text x="74" y="' + (top - 10) + '" class="sc-s">vent</text>' + radar +
        '<path d="M200,' + (top + H - 8) + ' H262" class="impulse"/>' + D.transmitter(300, top + H - 78, "LIT-401", lcd, { dp: true }) +
        '<text x="208" y="' + (top + H + 18) + '" class="sc-s">HP tap · LP vented</text>' + wiring(346, top + H - 88, live, o.I, o.V, o.plcText, "m", o.alarm, "PLC", "AI-04"),
        "Open tank with hydrostatic level transmitter LIT-401; actual level " + fmt(st.pv, 2) + " m, indicated " + fmt(st.model.indicated, 2) + " m");
    },
    extra: function (st) {
      var rows = [["Hydrostatic DP ρ·g·h", fmt(st.model.dp / 100, 2), "mbar"], ["Transmitter URV (calibrated)", fmt(st.model.urv / 100, 2), "mbar"], ["Level computed by transmitter", fmt(st.model.indicated, 3), "m"]];
      if (Math.abs(st.rhoA - st.rhoC) > 1e-9) rows.push(["Density error effect", fmt((st.rhoA / st.rhoC - 1) * 100, 1), "% of reading"]);
      return rows;
    },
    truePv: function (st) { return st.pv; }
  };

  /* ---------------- control valve (output loop; dynamics stepped by the timer) ---------------- */
  var VALVE = {
    fields: [
      { name: "I", label: "Controller output (AO)", unit: "mA", type: "range", min: 0, max: 22, step: 0.1, value: 12 },
      { name: "action", label: "Positioner action", type: "select", options: [["direct", "Direct: 4 mA → 0 %"], ["reverse", "Reverse: 4 mA → 100 %"]], value: "direct" },
      { name: "fail", label: "Actuator fail action (spring)", type: "select", options: [["FC", "Air-to-open → fail closed (FC)"], ["FO", "Air-to-close → fail open (FO)"]], value: "FC" },
      { name: "tau", label: "Actuator time constant", unit: "s", value: 1.5 }, { name: "db", label: "Dead band (stiction)", unit: "% travel", value: 0.5 },
      { name: "char", label: "Inherent characteristic", type: "select", options: [["equal", "Equal percentage (R = 50)"], ["linear", "Linear"], ["quick", "Quick opening"]], value: "equal" },
      { name: "fault", label: "Fault injection", type: "select", options: [["none", "No fault"], ["air", "Instrument air lost"], ["signal", "Command signal lost (0 mA)"], ["stuck", "Sticking valve (dead band 8 %)"]], value: "none" }]
  };

  /* ---------------- PLC / DCS analog input ---------------- */
  var AIMOD = {
    fields: [
      { name: "I", label: "Input current", unit: "mA", type: "range", min: 0, max: 24, step: 0.05, value: 12 },
      { name: "R", label: "Input (shunt) resistance", unit: "Ω", value: 250 },
      { name: "rawLo", label: "Counts at 4 mA", unit: "example", value: 0 }, { name: "rawHi", label: "Counts at 20 mA", unit: "example", value: 32000 },
      { name: "rawMin", label: "ADC lower limit", unit: "counts", value: -2000 }, { name: "rawMax", label: "ADC upper limit", unit: "counts", value: 34000 },
      { name: "euLo", label: "Engineering value at 4 mA", unit: "bar", value: 0 }, { name: "euHi", label: "Engineering value at 20 mA", unit: "bar", value: 10 },
      { name: "aL", label: "Low alarm (L)", unit: "bar", value: 1 }, { name: "aH", label: "High alarm (H)", unit: "bar", value: 9 }]
  };

  /* ---------------- controller ---------------- */
  var sims = [];
  function Sim(root) {
    var kind = root.getAttribute("data-sim"); this.kind = kind; this.root = root; this.playing = true; this.tick = 0;
    var def = kind === "valve" ? VALVE : kind === "ai" ? AIMOD : DEV[kind];
    this.def = def;
    var fields = def.fields.map(function (f) { return field(Object.assign({ sim: kind }, f)); }).join("");
    root.querySelector(".sim-form").innerHTML = fields +
      '<div class="btn-row"><button type="button" class="btn sm" data-play aria-pressed="true">Pause</button><button type="button" class="btn sm" data-reset>Reset</button>' +
      '<button type="button" class="btn sm" data-ex>Example</button></div>';
    this.form = root.querySelector(".sim-form"); this.stage = root.querySelector(".sim-stage"); this.out = root.querySelector(".sim-read");
    this.trend = new K.Trend(root.querySelector(".sim-trend"), { lo: 0, hi: 10, unit: def.trendUnit || "",
      labels: kind === "valve" ? ["Commanded travel", "Actual travel"] : kind === "ai" ? ["Input (% of span)", "Engineering value (% of span)"] : ["Actual process value", "Value shown in PLC/DCS"] });
    this.actual = null;
    var self = this, f = this.form;
    f.addEventListener("input", function (e) {
      var n = e.target.name;
      if (n && n.slice(-2) === "_n") { var r = f.elements[n.slice(0, -2)]; if (r && isFinite(parseFloat(e.target.value))) r.value = e.target.value; }
      else if (n && f.elements[n + "_n"]) f.elements[n + "_n"].value = e.target.value;
      self.update(true);
    });
    f.addEventListener("change", function () { self.update(true); });
    f.querySelector("[data-play]").addEventListener("click", function (e) {
      self.playing = !self.playing; e.target.textContent = self.playing ? "Pause" : "Play"; e.target.setAttribute("aria-pressed", self.playing ? "true" : "false");
      self.root.classList.toggle("paused", !self.playing);
    });
    f.querySelector("[data-reset]").addEventListener("click", function () { self.reset(); });
    f.querySelector("[data-ex]").addEventListener("click", function () { self.example(); });
    this.reset();
  }
  Sim.prototype.reset = function () {
    var f = this.form;
    this.def.fields.forEach(function (d) { var el = f.elements[d.name]; if (!el) return; if (d.type === "check") el.checked = !!d.value; else el.value = d.value; if (f.elements[d.name + "_n"]) f.elements[d.name + "_n"].value = d.value; });
    this.actual = null; this.trend.clear(); this.update(true);
  };
  Sim.prototype.example = function () {
    var f = this.form, ex = { pit: { pv: 7.5, fault: "highR" }, tit: { pv: 120, fault: "none" }, fit: { pv: 60, extract: false }, lit: { pv: 3.2, rhoA: 850 },
      valve: { I: 16, fault: "stuck" }, ai: { I: 3.4 } }[this.kind] || {};
    Object.keys(ex).forEach(function (k) { var el = f.elements[k]; if (!el) return; if (el.type === "checkbox") el.checked = ex[k]; else el.value = ex[k]; if (f.elements[k + "_n"]) f.elements[k + "_n"].value = ex[k]; });
    this.update(true);
  };
  Sim.prototype.update = function (fromInput) {
    try {
      if (this.kind === "valve") return this.updateValve(fromInput);
      if (this.kind === "ai") return this.updateAi();
      var st = this.def.state(this.form), lp = loopFor(st), o = loopReadouts(st, lp);
      o.V = lp.V;
      var bad = !isFinite(o.plc) || o.status === "bad";
      o.plcText = lp.error ? "CONFIG" : o.diag && o.diag.severity === "bad" ? "BAD PV" : fmt(o.plc, st.kind === "F" ? 0 : st.kind === "T" ? 1 : 2);
      o.alarm = lp.error || (o.diag && o.diag.severity === "bad");
      this.stage.innerHTML = this.def.scene(st, o);
      var span = st.tx.urv - st.tx.lrv;
      var rows = [["Actual process value", fmt(this.def.truePv(st), 2), st.tx.unit], ["Loop current", fmt(o.I, 3), "mA"],
                  ["Voltage across the 250 Ω AI input", fmt(o.aiV, 3), "V"], ["Percent of span", isFinite(o.I) ? fmt((o.I - 4) / 16 * 100, 1) : "—", "%"],
                  ["PLC/DCS value", o.plcText, st.tx.unit], ["Transmitter terminal voltage", isFinite(o.txV) ? fmt(o.txV, 2) : "—", "V"]].concat(this.def.extra(st));
      this.out.innerHTML = '<div class="out-badges">' + K.badge(o.status, o.status === "ok" ? "Signal healthy" : o.status === "warn" ? "Check warning" : "Signal fault") + "</div>" +
        '<p class="sim-msg">' + esc(o.msg) + "</p>" + K.gauge(isFinite(o.I) ? o.I : 0) + tableRows(rows);
      this.trend.range(Math.min(st.tx.lrv, st.tx.urv), Math.max(st.tx.lrv, st.tx.urv) || 1, st.tx.unit);
      this.last = { a: this.def.truePv(st), b: bad ? NaN : o.plc };
      if (fromInput && !this.playing) this.trend.draw();
    } catch (e) {
      this.out.innerHTML = '<div class="out-error" role="alert"><b>Check the inputs.</b> ' + esc(e.userError ? e.message : "Unexpected error.") + "</div>";
      if (!e.userError) console.error(e);
    }
  };
  function tableRows(rows) {
    return '<table class="data out-table"><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td class="num">' + r[1] + '</td><td class="u">' + esc(r[2]) + "</td></tr>"; }).join("") + "</tbody></table>";
  }
  Sim.prototype.valveTarget = function () {
    var f = this.form, I = read(f, "I"), fault = read(f, "fault"), fail = read(f, "fail");
    var c = X.valveCommand(fault === "signal" ? 0 : I, read(f, "action")), failPos = fail === "FC" ? 0 : 100;
    var target = c.pct, why = "Positioner drives the stem to the commanded travel.";
    if (fault === "air") { target = failPos; why = "No instrument air: the actuator spring drives the valve to its fail position (" + (fail === "FC" ? "closed" : "open") + "), whatever the command."; }
    else if (fault === "signal" || c.signalLost) { target = failPos; why = "Command below 3.6 mA: many positioners vent the actuator on signal loss, so the spring takes the valve to its fail position. Check the positioner manual; behaviour is device-specific."; }
    return { cmd: c.pct, target: target, why: why, sat: c.saturated, I: fault === "signal" ? 0 : I };
  };
  Sim.prototype.updateValve = function () {
    var f = this.form, t = this.valveTarget(); if (this.actual === null) this.actual = t.target;
    var act = this.actual, kind = read(f, "char"), cv = X.inherent(Math.max(0, Math.min(1, act / 100)), kind, 50);
    var plugY = 222 - 26 * act / 100, speed = K.reduced ? 0 : 8 * cv;        // plug on the seat (222) when closed
    var fault = read(f, "fault");
    this.stage.innerHTML = sceneSvg(D.pipe(20, 230, 560, 50) + D.flowDots(20, 230, 560, 50, speed, "fd-valve") +
      '<path d="M250,205 h80 l14,25 l-14,25 h-80 l-14,-25 z" class="valve-body"/>' +
      '<rect x="286" y="78" width="8" height="' + (plugY - 78) + '" class="valve-stem"/>' +
      '<rect x="276" y="' + plugY + '" width="28" height="14" rx="3" class="valve-plug"/>' +
      '<path d="M230,40 h120 a12,12 0 0 1 12,12 v26 h-144 v-26 a12,12 0 0 1 12,-12 z" class="actuator"/><text x="290" y="64" text-anchor="middle" class="sc-s">spring diaphragm actuator</text>' +
      '<rect x="380" y="92" width="70" height="56" rx="6" class="positioner"/><text x="415" y="116" text-anchor="middle" class="sc-t">ZY</text><text x="415" y="134" text-anchor="middle" class="sc-s">positioner</text>' +
      '<path d="M380,120 H294" class="feedback"/><path d="M415,92 V60 H366" class="air' + (fault === "air" ? " off" : "") + '"/><text x="420" y="54" class="sc-s">' + (fault === "air" ? "air lost" : "instrument air") + "</text>" +
      D.wire("M450,120 H600", t.I > 0.5 && !K.reduced, t.I) + '<text x="470" y="112" class="sc-s">' + fmt(t.I, 1) + ' mA from AO</text>' +
      '<g transform="translate(610,60)"><rect width="90" height="190" rx="6" class="dv-box"/><text x="45" y="20" text-anchor="middle" class="sc-s">travel</text>' +
      '<rect x="20" y="30" width="16" height="140" class="bar-bg"/><rect x="20" y="' + (30 + 140 * (1 - t.cmd / 100)) + '" width="16" height="' + (140 * t.cmd / 100) + '" class="bar-cmd"/>' +
      '<rect x="54" y="30" width="16" height="140" class="bar-bg"/><rect x="54" y="' + (30 + 140 * (1 - act / 100)) + '" width="16" height="' + (140 * act / 100) + '" class="bar-act"/>' +
      '<text x="28" y="184" text-anchor="middle" class="sc-s">cmd</text><text x="62" y="184" text-anchor="middle" class="sc-s">act</text></g>' +
      '<text x="40" y="290" class="sc-s">Flow animation is illustrative: real flow also depends on the pressure drop across the valve.</text>',
      "Control valve with actuator and positioner; command " + fmt(t.cmd, 1) + " percent, actual travel " + fmt(act, 1) + " percent");
    var rows = [["Command signal", fmt(t.I, 2), "mA"], ["Commanded travel", fmt(t.cmd, 1), "%"], ["Target after fail logic", fmt(t.target, 1), "%"], ["Actual travel (simulated)", fmt(act, 1), "%"],
                ["Position deviation", fmt(act - t.target, 1), "%"], ["Inherent relative Cv at actual travel", fmt(cv * 100, 1), "%"]];
    var st = Math.abs(act - t.target) > Math.max(read(f, "db"), fault === "stuck" ? 8 : 0) + 0.2 ? "warn" : t.target !== t.cmd ? "bad" : "ok";
    this.out.innerHTML = '<div class="out-badges">' + K.badge(st, st === "ok" ? "Travel follows command" : st === "bad" ? "Valve at fail position" : "Travel deviates from command") + "</div>" +
      '<p class="sim-msg">' + esc(t.why) + "</p>" + tableRows(rows);
    this.trend.range(0, 100, "% travel");
    this.last = { a: t.cmd, b: act };
  };
  Sim.prototype.stepValve = function (dt) {
    var f = this.form, t = this.valveTarget(), db = read(f, "fault") === "stuck" ? 8 : Math.max(0, read(f, "db") || 0), tau = Math.max(0.05, read(f, "tau") || 1);
    if (this.actual === null) this.actual = t.target;
    this.actual = X.valveStep(this.actual, t.target, dt, tau, db);
  };
  Sim.prototype.updateAi = function () {
    var f = this.form, o = { I: read(f, "I"), R: read(f, "R"), rawLo: read(f, "rawLo"), rawHi: read(f, "rawHi"), rawMin: read(f, "rawMin"), rawMax: read(f, "rawMax"),
                             euLo: read(f, "euLo"), euHi: read(f, "euHi"), alarms: { L: read(f, "aL"), H: read(f, "aH") } };
    var r = X.aiModule(o), sev = r.diagnosis.severity, alarm = r.alarms.length ? r.alarms.join("/") : "";
    var eu = r.signalFault ? "BAD" : fmt(r.eu, 2);
    this.stage.innerHTML = sceneSvg(
      '<text x="20" y="34" class="sc-t">From field transmitter</text>' + D.wire("M20,80 H110", o.I > 0.5 && !K.reduced, o.I) + '<text x="24" y="70" class="sc-s">' + fmt(o.I, 2) + " mA</text>" +
      '<rect x="110" y="40" width="580" height="250" rx="10" class="dv-box"/><text x="130" y="64" class="sc-t">Analog input channel (educational model)</text>' +
      '<g transform="translate(130,90)"><rect width="130" height="120" rx="8" class="blk"/><text x="65" y="22" text-anchor="middle" class="sc-s">input shunt</text>' +
      '<path d="M20,70 h18 l6,-12 l10,24 l10,-24 l10,24 l10,-24 l6,12 h20" class="sym-l"/><text x="65" y="104" text-anchor="middle" class="sc-v">' + fmt(r.V, 3) + " V</text></g>" +
      '<path d="M260,150 H300" class="arrow"/><g transform="translate(300,90)"><rect width="130" height="120" rx="8" class="blk"/><text x="65" y="22" text-anchor="middle" class="sc-s">ADC (counts)</text>' +
      '<text x="65" y="74" text-anchor="middle" class="sc-v">' + r.counts.toLocaleString("en-US") + "</text>" + (r.clipped ? '<text x="65" y="100" text-anchor="middle" class="sc-s">clipped at limit</text>' : "") + "</g>" +
      '<path d="M430,150 H470" class="arrow"/><g transform="translate(470,90)"><rect width="190" height="120" rx="8" class="blk"/><text x="95" y="22" text-anchor="middle" class="sc-s">scaling → engineering units</text>' +
      '<text x="95" y="74" text-anchor="middle" class="sc-v">' + eu + " bar</text>" +
      '<circle cx="40" cy="100" r="6" class="led ' + (r.alarms.indexOf("L") >= 0 ? "warn" : "") + '"/><text x="50" y="104" class="sc-s">L</text>' +
      '<circle cx="90" cy="100" r="6" class="led ' + (r.alarms.indexOf("H") >= 0 ? "warn" : "") + '"/><text x="100" y="104" class="sc-s">H</text>' +
      '<circle cx="140" cy="100" r="6" class="led ' + (sev === "bad" ? "bad" : "") + '"/><text x="150" y="104" class="sc-s">fault</text></g>' +
      '<text x="130" y="246" class="sc-s">counts = counts@4mA + (I − 4)/16 × (counts@20mA − counts@4mA), clamped to the ADC limits</text>' +
      '<text x="130" y="264" class="sc-s">Count ranges here are example values, not a vendor specification.</text>',
      "Analog input: " + fmt(o.I, 2) + " mA, " + fmt(r.V, 3) + " volts, " + r.counts + " counts, " + eu + " bar");
    var rows = [["Input current", fmt(o.I, 3), "mA"], ["Voltage across shunt", fmt(r.V, 3), "V"], ["ADC counts", r.counts.toLocaleString("en-US"), r.clipped ? "clipped" : ""],
                ["Engineering value", eu, "bar"], ["Resolution", fmt(r.resolution, 5), "bar per count"], ["Process alarms", alarm || "none", ""], ["Signal status (NE43 bands)", r.diagnosis.label, ""]];
    this.out.innerHTML = '<div class="out-badges">' + K.badge(sev === "ok" ? "ok" : sev, sev === "ok" ? "Valid measurement" : r.diagnosis.label) + "</div>" + tableRows(rows);
    var span = o.euHi - o.euLo;
    this.trend.range(-10, 110, "% of span");
    this.last = { a: (o.I - 4) / 16 * 100, b: r.signalFault ? NaN : (r.eu - o.euLo) / span * 100 };
  };

  Array.prototype.forEach.call(document.querySelectorAll(".sim[data-sim]"), function (el) { sims.push(new Sim(el)); });
  if (!sims.length) return;
  window.__sims = sims;
  var acc = 0;
  setInterval(function () {
    acc += 0.1;
    sims.forEach(function (s) {
      if (!s.playing || s.root.offsetParent === null) return;
      if (s.kind === "valve") { s.stepValve(0.1); s.updateValve(); }
      if (acc >= 0.5 && s.last) s.trend.push(s.last.a, s.last.b);
    });
    if (acc >= 0.5) acc = 0;
  }, 100);
  document.addEventListener("tabchange", function () { sims.forEach(function (s) { s.update(); }); });
})();

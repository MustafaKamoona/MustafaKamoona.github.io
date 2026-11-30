/* Instrumentation calculation library (Oil & Gas Instrumentation Lab).
   Pure functions, no DOM access. Exposed as window.InstCalc.
   Educational, idealised relationships; not certified engineering software.
   Verified by tests/instcalc.test.html against references from tests/make_inst_reference.py. */
(function (root) {
  "use strict";

  function fail(msg) { var e = new Error(msg); e.userError = true; throw e; }
  function need(c, msg) { if (!c) fail(msg); }
  function fin() { for (var i = 0; i < arguments.length; i++) if (typeof arguments[i] !== "number" || !isFinite(arguments[i])) return false; return true; }

  /* ================================================================ 4–20 mA scaling (linear) */
  // PV = LRV + (I - 4)/16 * (URV - LRV);  I = 4 + 16 (PV - LRV)/(URV - LRV)
  function checkRange(lrv, urv, allowReversed) {
    need(fin(lrv, urv), "Enter numeric LRV and URV.");
    need(lrv !== urv, "LRV and URV must differ (span cannot be zero).");
    if (urv < lrv) need(!!allowReversed, "URV is below LRV. Tick “reversed range” only if the transmitter is deliberately configured for a reversed output.");
  }
  function pvToCurrent(pv, lrv, urv, allowReversed) {
    checkRange(lrv, urv, allowReversed);
    need(fin(pv), "Enter a numeric process value.");
    var frac = (pv - lrv) / (urv - lrv);
    return { I: 4 + 16 * frac, pct: frac * 100, span: urv - lrv, outside: frac < 0 || frac > 1 };
  }
  function currentToPv(I, lrv, urv, allowReversed) {
    checkRange(lrv, urv, allowReversed);
    need(fin(I) && I >= 0, "Current must be a number ≥ 0 mA.");
    var frac = (I - 4) / 16;
    return { pv: lrv + frac * (urv - lrv), pct: frac * 100, span: urv - lrv, outside: I < 4 || I > 20 };
  }
  // DP flow transmitter, square-root relationship at constant density:
  // linear DP output: I = 4 + 16 * dp/dpMax ; flow = qMax * sqrt(dp/dpMax)
  function sqrtCurrentToFlow(I, qMax, cutoffPct) {
    need(fin(I, qMax) && qMax > 0, "Enter a positive maximum flow.");
    var dpFrac = (I - 4) / 16;
    cutoffPct = fin(cutoffPct) ? cutoffPct : 0;
    var flowFrac = dpFrac > 0 ? Math.sqrt(dpFrac) : 0;
    var cut = flowFrac * 100 < cutoffPct;
    return { dpPct: dpFrac * 100, flowPct: cut ? 0 : flowFrac * 100, flow: cut ? 0 : flowFrac * qMax, cutoffActive: cut, rawFlowPct: flowFrac * 100 };
  }

  /* ================================================================ loop voltage budget (series loop) */
  // Vs = Vtx + I * sum(R) + sum(Vdrop)  ->  Vtx = Vs - I*Rtot - Vdrops
  function loopBudget(o) {
    var Vs = +o.Vs, Vmin = +o.Vmin, Vmax = o.Vmax === "" || o.Vmax === undefined ? NaN : +o.Vmax;
    var Rrx = +o.Rrx, Rcable = +o.Rcable, Rother = +(o.Rother || 0), Vdrop = +(o.Vdrop || 0), I = +o.I, Iworst = +o.Iworst;
    need(fin(Vs, Vmin, Rrx, Rcable, Rother, Vdrop, I, Iworst), "Enter numeric values for all fields.");
    need(Vs > 0 && Vmin >= 0, "Supply must be positive and transmitter minimum voltage non-negative.");
    need(Rrx >= 0 && Rcable >= 0 && Rother >= 0 && Vdrop >= 0, "Resistances and voltage drops cannot be negative.");
    need(I >= 0 && I <= 30 && Iworst > 0 && Iworst <= 30, "Currents must be between 0 and 30 mA.");
    var Rtot = Rrx + Rcable + Rother, A = I / 1000, Aw = Iworst / 1000;
    var Vtx = Vs - A * Rtot - Vdrop, VtxW = Vs - Aw * Rtot - Vdrop;
    var Rmax = (Vs - Vdrop - Vmin) / Aw;
    return {
      Rtot: Rtot, VRrx: A * Rrx, VRcable: A * Rcable, VRother: A * Rother, Vtx: Vtx, margin: Vtx - Vmin,
      VtxWorst: VtxW, marginWorst: VtxW - Vmin, RmaxAllowed: Rmax, RheadRoom: Rmax - Rtot,
      ok: VtxW >= Vmin, overVoltage: isFinite(Vmax) ? Vtx > Vmax : false,
      VsMinRequired: Vmin + Aw * Rtot + Vdrop
    };
  }

  /* ================================================================ resistor / voltage conversion */
  function resistorSignal(R, Imin, Imax, ratingW) {
    need(fin(R, Imin, Imax) && R > 0 && Imax > Imin && Imin >= 0, "Enter R > 0 and 0 ≤ Imin < Imax.");
    var out = { Vmin: Imin / 1000 * R, Vmax: Imax / 1000 * R, Pmax: Math.pow(Imax / 1000, 2) * R };
    if (fin(ratingW) && ratingW > 0) { out.loadingPct = out.Pmax / ratingW * 100; out.withinHalfRating = out.Pmax <= 0.5 * ratingW; out.withinRating = out.Pmax <= ratingW; }
    return out;
  }
  function ohmsLaw(V, ImA) {
    need(fin(V, ImA) && ImA > 0, "Enter a voltage and a current greater than 0 mA.");
    var A = ImA / 1000;
    return { R: V / A, P: V * A };
  }

  /* ================================================================ signal diagnostics (NAMUR NE43 defaults) */
  // NE43: measurement information 3.8 … 20.5 mA; failure information <= 3.6 mA or >= 21.0 mA.
  var NE43 = { open: 0.5, failLow: 3.6, measLow: 3.8, measHigh: 20.5, failHigh: 21.0, implausible: 24.0 };
  var CAUSES = {
    open: ["Open circuit: broken wire, loose terminal, open fuse or disconnected connector", "Loop power supply off or tripped", "Transmitter not connected or reverse-connected (reverse-polarity protection blocks current)", "Barrier or isolator fuse blown"],
    failLow: ["Transmitter signalling a detected fault with its downscale alarm (check the device diagnostics)", "Sensor failure detected by the transmitter (e.g. open RTD or thermocouple)", "Insufficient loop voltage at high signal can also cause unexpected low readings — check the voltage budget", "Device in fixed-current or test mode"],
    gapLow: ["Not defined by NE43: may be a vendor-specific under-range, a diagnostic level, or a supply/voltage problem", "Compare with the transmitter’s configured saturation and alarm levels"],
    underRange: ["Process below the lower range value (the transmitter saturates near 3.8 mA under NE43)", "Zero shift or calibration error", "Wrong range configured in the transmitter or in the AI channel"],
    normal: ["Signal inside the normal 4–20 mA measurement range", "This does not prove the reading is correct: compare with a local indicator or a second measurement if in doubt"],
    overRange: ["Process above the upper range value (the transmitter saturates near 20.5 mA under NE43)", "Span or calibration error", "Range mismatch between transmitter and AI channel"],
    gapHigh: ["Not defined by NE43: may be a vendor-specific over-range or diagnostic level", "Compare with the transmitter’s configured saturation and alarm levels"],
    failHigh: ["Transmitter signalling a detected fault with its upscale alarm", "Sensor fault with upscale burnout configured", "Device in fixed-current or simulation mode"],
    implausible: ["Current above typical alarm levels: possible short across the transmitter terminals or wiring fault", "Device that is not current-limited, or incorrect AI input type", "Meter or AI channel measurement error"]
  };
  function diagnose(ImA, th) {
    th = th || NE43;
    need(fin(ImA) && ImA >= 0, "Enter a current of 0 mA or more.");
    need(th.open < th.failLow && th.failLow <= th.measLow && th.measLow < 4 && th.measHigh > 20 && th.failHigh >= th.measHigh && th.implausible > th.failHigh,
      "Thresholds must be ordered: open < low failure ≤ low measurement < 4 mA; 20 mA < high measurement ≤ high failure < implausible.");
    var cat, label, severity;
    if (ImA < th.open) { cat = "open"; label = "Near 0 mA: possible open circuit or loss of loop power"; severity = "bad"; }
    else if (ImA <= th.failLow) { cat = "failLow"; label = "Low failure / alarm region"; severity = "bad"; }
    else if (ImA < th.measLow) { cat = "gapLow"; label = "Between the low failure and measurement bands"; severity = "warn"; }
    else if (ImA < 4) { cat = "underRange"; label = "Below 4 mA: under-range measurement"; severity = "warn"; }
    else if (ImA <= 20) { cat = "normal"; label = "Normal measurement range"; severity = "ok"; }
    else if (ImA <= th.measHigh) { cat = "overRange"; label = "Above 20 mA: over-range measurement"; severity = "warn"; }
    else if (ImA < th.failHigh) { cat = "gapHigh"; label = "Between the high measurement and failure bands"; severity = "warn"; }
    else if (ImA < th.implausible) { cat = "failHigh"; label = "High failure / alarm region"; severity = "bad"; }
    else { cat = "implausible"; label = "Unusually high current: possible wiring fault"; severity = "bad"; }
    return { category: cat, label: label, severity: severity, causes: CAUSES[cat].slice(), pct: (ImA - 4) / 16 * 100 };
  }

  /* ================================================================ pressure */
  // conventional definitions: water columns use 1000 kg/m^3 and g_n = 9.80665 m/s^2; mmHg/inHg conventional
  var P_UNITS = { Pa: 1, kPa: 1e3, MPa: 1e6, bar: 1e5, mbar: 100, psi: 6894.757293168361, atm: 101325, "kgf/cm²": 98066.5,
    mmHg: 133.322387415, inHg: 3386.388640341, mmH2O: 9.80665, mH2O: 9806.65, inH2O: 249.08891 };
  function pConvert(v, from, to) {
    need(fin(v), "Enter a numeric pressure.");
    need(P_UNITS[from] && P_UNITS[to], "Unknown pressure unit.");
    return v * P_UNITS[from] / P_UNITS[to];
  }
  // gauge <-> absolute (same unit for all inputs)
  function gaugeToAbs(pg, patm) { need(fin(pg, patm) && patm > 0, "Atmospheric pressure must be positive."); var pa = pg + patm; need(pa >= 0, "Absolute pressure would be negative: the gauge value is below a perfect vacuum."); return pa; }
  function absToGauge(pa, patm) { need(fin(pa, patm) && pa >= 0 && patm > 0, "Absolute pressure must be ≥ 0 and atmospheric pressure positive."); return pa - patm; }
  // hydrostatic pressure of a liquid column: p = rho g h  [Pa]
  function hydrostatic(rho, h, g) {
    g = fin(g) ? g : 9.80665;
    need(fin(rho, h) && rho > 0 && g > 0, "Density and g must be positive.");
    return rho * g * h;
  }
  function rangeInfo(lrv, urv, url) {
    need(fin(lrv, urv) && urv !== lrv, "Enter different, numeric LRV and URV.");
    var span = urv - lrv, out = { span: span };
    if (fin(url) && url > 0) { out.turndown = url / Math.abs(span); out.urvWithinUrl = Math.max(Math.abs(lrv), Math.abs(urv)) <= url; }
    return out;
  }

  /* ================================================================ temperature: Pt RTD (IEC 60751 Callendar–Van Dusen) */
  var CVD = { A: 3.9083e-3, B: -5.775e-7, C: -4.183e-12 };
  function cvd(t, R0) {                           // unchecked Callendar–Van Dusen evaluation
    var r = 1 + CVD.A * t + CVD.B * t * t;
    if (t < 0) r += CVD.C * (t - 100) * t * t * t;
    return R0 * r;
  }
  function rtdResistance(t, R0) {
    R0 = fin(R0) ? R0 : 100;
    need(fin(t), "Enter a numeric temperature.");
    need(t >= -200 && t <= 850, "The IEC 60751 equation is defined from −200 °C to +850 °C.");
    return cvd(t, R0);
  }
  function rtdTemperature(R, R0) {
    R0 = fin(R0) ? R0 : 100;
    need(fin(R) && R > 0 && R0 > 0, "Enter a positive resistance.");
    var rMin = rtdResistance(-200, R0), rMax = rtdResistance(850, R0);
    need(R >= rMin - 1e-9 && R <= rMax + 1e-9, "Resistance is outside the IEC 60751 range (" + rMin.toFixed(3) + "–" + rMax.toFixed(3) + " Ω for R0 = " + R0 + " Ω).");
    var q = (-CVD.A + Math.sqrt(CVD.A * CVD.A - 4 * CVD.B * (1 - R / R0))) / (2 * CVD.B);
    if (R >= R0) return q;                         // exact inverse for t >= 0
    var t = q;                                     // Newton on the full equation for t < 0
    for (var i = 0; i < 50; i++) {
      var f = cvd(t, R0) - R;
      var d = R0 * (CVD.A + 2 * CVD.B * t + CVD.C * (4 * t * t * t - 300 * t * t));
      var step = f / d; t -= step;
      if (Math.abs(step) < 1e-12) break;
    }
    return Math.max(-200, t);
  }

  /* ================================================================ flow */
  var Q_UNITS = { "m³/h": 1 / 3600, "m³/s": 1, "L/s": 1e-3, "L/min": 1e-3 / 60, "US gpm": 3.785411784e-3 / 60, "bbl/d": 0.158987294928 / 86400, "ft³/h": 0.028316846592 / 3600 };
  var M_UNITS = { "kg/s": 1, "kg/h": 1 / 3600, "t/h": 1000 / 3600, "lb/h": 0.45359237 / 3600 };
  function qConvert(v, from, to) { need(fin(v), "Enter a numeric flow."); need(Q_UNITS[from] && Q_UNITS[to], "Unknown flow unit."); return v * Q_UNITS[from] / Q_UNITS[to]; }
  function mConvert(v, from, to) { need(fin(v), "Enter a numeric flow."); need(M_UNITS[from] && M_UNITS[to], "Unknown mass-flow unit."); return v * M_UNITS[from] / M_UNITS[to]; }
  // constant density: q = qMax sqrt(dp/dpMax)
  function dpToFlow(dp, dpMax, qMax) {
    need(fin(dp, dpMax, qMax) && dpMax > 0 && qMax > 0, "Enter positive full-scale DP and flow.");
    need(dp >= 0, "Differential pressure must be ≥ 0 for this one-directional model.");
    var r = dp / dpMax;
    return { q: qMax * Math.sqrt(r), flowPct: 100 * Math.sqrt(r), dpPct: 100 * r, Ilinear: 4 + 16 * r, Isqrt: 4 + 16 * Math.sqrt(r) };
  }
  function flowToDp(q, dpMax, qMax) {
    need(fin(q, dpMax, qMax) && dpMax > 0 && qMax > 0 && q >= 0, "Enter positive values.");
    var r = q / qMax;
    return { dp: dpMax * r * r, dpPct: 100 * r * r, flowPct: 100 * r };
  }

  /* ================================================================ level (hydrostatic, DP transmitter) */
  // dp = p_HP - p_LP measured by a transmitter located d metres below the lower tap.
  // open / dry leg:  dp = rhoL g (h + d)                     -> h = dp/(rhoL g) - d
  // wet leg (seal fluid rhoW filling LP leg from upper tap, H above lower tap):
  //                  dp = rhoL g (h + d) - rhoW g (H + d)    -> h = (dp + rhoW g (H + d))/(rhoL g) - d
  function level(o) {
    var mode = o.mode, dp = +o.dp, rhoL = +o.rhoL, g = fin(+o.g) ? +o.g : 9.80665, d = +(o.d || 0), hMax = +o.hMax, rhoW = +(o.rhoW || 0), H = +(o.H || 0);
    need(fin(dp, rhoL, g, d, hMax) && rhoL > 0 && g > 0 && hMax > 0 && d >= 0, "Enter a positive density, g and measuring range; d ≥ 0.");
    var dpAt;
    if (mode === "wet") {
      need(fin(rhoW, H) && rhoW > 0 && H > 0, "Wet leg: enter the seal-fluid density and the tap separation H.");
      need(hMax <= H + 1e-12, "The measuring range cannot exceed the distance between the taps.");
      dpAt = function (h) { return rhoL * g * (h + d) - rhoW * g * (H + d); };
    } else {
      need(mode === "open" || mode === "dry", "Unknown tank arrangement.");
      dpAt = function (h) { return rhoL * g * (h + d); };
    }
    var h = mode === "wet" ? (dp + rhoW * g * (H + d)) / (rhoL * g) - d : dp / (rhoL * g) - d;
    return { h: h, pct: h / hMax * 100, lrv: dpAt(0), urv: dpAt(hMax), outside: h < -1e-9 || h > hMax + 1e-9 };
  }

  /* ================================================================ control valve */
  function valveCommand(I, action) {
    need(fin(I) && I >= 0, "Enter a current ≥ 0 mA.");
    var pct = (I - 4) / 16 * 100;
    if (action === "reverse") pct = 100 - pct;
    var clamped = Math.min(100, Math.max(0, pct));
    return { pctRaw: pct, pct: clamped, saturated: clamped !== pct, signalLost: I < 3.6 };
  }
  // inherent characteristic (relative flow coefficient at constant pressure drop) for travel x in [0, 1]
  function inherent(x, kind, R) {
    need(fin(x) && x >= 0 && x <= 1, "Travel must be between 0 and 100 %.");
    if (kind === "linear") return x;
    if (kind === "equal") { R = fin(R) ? R : 50; need(R > 1, "Rangeability must be greater than 1."); return Math.pow(R, x - 1); }
    if (kind === "quick") return Math.sqrt(x);
    fail("Unknown characteristic.");
  }

  /* ================================================================ process control: FOPDT + PID */
  // Process (units in % of range): tau dy/dt = -y + K (u(t - theta) + dist(t - theta)), sampled with ZOH (exact).
  // Controller (ISA ideal form): u = bias + Kc [ e + (1/Ti) ∫e dt + Td d(e or -y)/dt ], derivative filter Td/N,
  // backward-Euler discretisation, output limits 0–100 % with clamping anti-windup.
  function simulateLoop(o) {
    var K = +o.K, tau = +o.tau, theta = +o.theta, dt = +o.dt, tEnd = +o.tEnd;
    need(fin(K, tau, theta, dt, tEnd) && tau > 0 && theta >= 0 && dt > 0 && tEnd > dt, "Enter a positive time constant, step, horizon and dead time ≥ 0.");
    need(K !== 0, "Process gain cannot be zero.");
    var n = Math.round(theta / dt), steps = Math.min(20000, Math.ceil(tEnd / dt));   // dead time rounded to whole samples
    var mode = o.mode || "closed", Kc = +o.Kc || 0, Ti = +o.Ti, Td = +(o.Td || 0), N = +(o.N || 10);
    var useI = fin(Ti) && Ti > 0, dOnPv = o.dOnPv !== false, limits = o.limits !== false;
    var sp0 = +o.sp0, sp1 = +o.sp1, tSp = +o.tSp, dist = +(o.dist || 0), tDist = +(o.tDist || 0);
    var u0 = fin(+o.u0) ? +o.u0 : sp0 / K;          // steady state at the initial setpoint
    var uStep = +(o.uStep || 0), tU = +(o.tU || 0);  // open-loop step in controller output
    var a = Math.exp(-dt / tau), b = K * (1 - a);
    var y = K * u0, t = [], Y = [], U = [], SP = [];
    var buf = []; for (var i = 0; i < n; i++) buf.push(u0);   // u history for dead time
    var integ = 0, dState = 0, ePrev = null, measPrev = y;
    var alpha = Td > 0 ? (Td / N) / (Td / N + dt) : 0;       // backward-Euler filtered derivative
    for (var k = 0; k <= steps; k++) {
      var tk = k * dt, sp = tk >= tSp ? sp1 : sp0, e = sp - y, u;
      if (mode === "open") {
        u = u0 + (tk >= tU ? uStep : 0);
      } else {
        var dSig = dOnPv ? -y : e;
        var dPrev = ePrev === null ? dSig : (dOnPv ? -measPrev : ePrev);
        dState = Td > 0 ? alpha * dState + (Kc * Td) / (Td / N + dt) * (dSig - dPrev) : 0;
        var integNew = useI ? integ + Kc * dt / Ti * e : 0;
        var uUnc = u0 + Kc * e + integNew + dState;
        if (limits) {
          // clamping anti-windup: freeze the integrator while the output is saturated and the
          // integral action would push it further into saturation (sign of Kc taken into account)
          if ((uUnc > 100 && Kc * e > 0) || (uUnc < 0 && Kc * e < 0)) { integNew = integ; uUnc = u0 + Kc * e + integNew + dState; }
          u = Math.min(100, Math.max(0, uUnc));
        } else {
          u = uUnc;
        }
        integ = integNew; ePrev = e; measPrev = y;
      }
      t.push(tk); Y.push(y); U.push(u); SP.push(sp);
      buf.push(u + (tk >= tDist ? dist : 0));
      var uDel = buf.shift();
      y = a * y + b * uDel;
    }
    return { t: t, y: Y, u: U, sp: SP, thetaUsed: n * dt, metrics: loopMetrics(t, Y, SP, sp0, sp1, tSp) };
  }
  function loopMetrics(t, y, sp, sp0, sp1, tSp) {
    var dSp = sp1 - sp0, out = { final: y[y.length - 1], iae: 0 };
    for (var i = 1; i < t.length; i++) out.iae += Math.abs(sp[i] - y[i]) * (t[i] - t[i - 1]);
    if (!dSp) return out;
    var peak = null, ts = NaN, band = 0.02 * Math.abs(dSp), last = null;
    for (i = 0; i < t.length; i++) {
      if (t[i] < tSp) continue;
      var dev = (y[i] - sp0) / dSp;
      if (peak === null || dev > peak) peak = dev;
      if (Math.abs(y[i] - sp1) > band) last = i;
    }
    out.overshootPct = Math.max(0, (peak - 1) * 100);
    out.settlingTime = last === null ? 0 : (last + 1 < t.length ? t[last + 1] - tSp : NaN);
    return out;
  }

  /* ================================================================ PLC / DCS analog input (educational model) */
  // Linear ADC representation: counts = rawLo + (I - 4)/16 * (rawHi - rawLo), rounded and clamped to [rawMin, rawMax].
  // The count range is a configurable example, not a vendor specification.
  function aiModule(o) {
    var I = +o.I, R = +o.R, rawLo = +o.rawLo, rawHi = +o.rawHi, rawMin = +o.rawMin, rawMax = +o.rawMax, euLo = +o.euLo, euHi = +o.euHi;
    need(fin(I, R, rawLo, rawHi, rawMin, rawMax, euLo, euHi), "Enter numeric values for all fields.");
    need(I >= 0 && I <= 30, "Input current must be between 0 and 30 mA.");
    need(R >= 0, "Input resistance cannot be negative.");
    need(rawHi > rawLo && rawMin <= rawLo && rawMax >= rawHi, "Counts must satisfy min ≤ count at 4 mA < count at 20 mA ≤ max.");
    need(euHi !== euLo, "Engineering range cannot be zero.");
    var exact = rawLo + (I - 4) / 16 * (rawHi - rawLo), counts = Math.round(exact), clamped = Math.min(rawMax, Math.max(rawMin, counts));
    var eu = euLo + (clamped - rawLo) / (rawHi - rawLo) * (euHi - euLo);
    var out = { V: I / 1000 * R, counts: clamped, countsExact: exact, clipped: clamped !== counts, eu: eu, pct: (I - 4) / 16 * 100,
                resolution: (euHi - euLo) / (rawHi - rawLo), diagnosis: diagnose(I) };
    var al = o.alarms || {}, act = [];
    if (fin(al.LL) && eu <= al.LL) act.push("LL"); else if (fin(al.L) && eu <= al.L) act.push("L");
    if (fin(al.HH) && eu >= al.HH) act.push("HH"); else if (fin(al.H) && eu >= al.H) act.push("H");
    out.alarms = act;
    out.signalFault = out.diagnosis.severity === "bad";
    return out;
  }

  /* ================================================================ calibration & loop check */
  // Five-point (or n-point) calibration assessment of a linear 4–20 mA transmitter.
  // error % of span = (I_measured - I_expected) / 16 mA * 100
  function calibration(lrv, urv, points, tolPct) {
    need(fin(lrv, urv) && lrv !== urv, "Enter different, numeric LRV and URV.");
    need(fin(tolPct) && tolPct > 0, "Tolerance must be a positive percentage of span.");
    need(Array.isArray(points) && points.length >= 2, "At least two test points are required.");
    var rows = points.map(function (p) {
      need(fin(p.pct), "Each point needs a percentage of span.");
      var Iexp = 4 + 16 * p.pct / 100, pv = lrv + (urv - lrv) * p.pct / 100;
      var has = fin(p.measured), err = has ? (p.measured - Iexp) / 16 * 100 : NaN;
      return { pct: p.pct, pv: pv, Iexp: Iexp, measured: has ? p.measured : null, errMA: has ? p.measured - Iexp : NaN, errPct: err,
               pass: has ? Math.abs(err) <= tolPct + 1e-12 : null };
    });
    var done = rows.filter(function (r) { return r.measured !== null; });
    var maxErr = done.reduce(function (m, r) { return Math.max(m, Math.abs(r.errPct)); }, 0);
    return { rows: rows, maxAbsErrPct: done.length ? maxErr : NaN, complete: done.length === rows.length,
             pass: done.length === rows.length ? done.every(function (r) { return r.pass; }) : null };
  }
  // simulated "as-found" output of a transmitter with zero and span errors (both in % of span):
  // I = 4 + 16 * (pct/100 * (1 + spanErr/100) + zeroErr/100)
  function asFound(pct, zeroErrPct, spanErrPct) {
    need(fin(pct, zeroErrPct, spanErrPct), "Enter numeric values.");
    return 4 + 16 * (pct / 100 * (1 + spanErrPct / 100) + zeroErrPct / 100);
  }
  // Loop check: inject a current, compare the expected AI value with the observed DCS value.
  function loopCheck(o) {
    var I = +o.I, txLrv = +o.txLrv, txUrv = +o.txUrv, aiLrv = +o.aiLrv, aiUrv = +o.aiUrv, tol = +o.tolPct, obs = o.observed === "" || o.observed === undefined ? NaN : +o.observed;
    need(fin(I, txLrv, txUrv, aiLrv, aiUrv, tol) && I >= 0 && tol > 0, "Enter numeric values (current ≥ 0, tolerance > 0).");
    need(txLrv !== txUrv && aiLrv !== aiUrv, "Ranges cannot have zero span.");
    var frac = (I - 4) / 16, fieldPv = txLrv + frac * (txUrv - txLrv), dcsExp = aiLrv + frac * (aiUrv - aiLrv);
    var out = { pct: frac * 100, fieldPv: fieldPv, dcsExpected: dcsExp, rangesMatch: txLrv === aiLrv && txUrv === aiUrv, diagnosis: diagnose(I) };
    if (fin(obs)) {
      out.diff = obs - dcsExp; out.diffPct = out.diff / (aiUrv - aiLrv) * 100; out.pass = Math.abs(out.diffPct) <= tol + 1e-12;
      out.diffFromField = obs - fieldPv;
    }
    return out;
  }

  /* ================================================================ valve travel dynamics (educational) */
  // First-order actuator response towards the commanded travel, with a dead band that models stiction:
  // the stem only moves when |command - actual| exceeds the dead band. a = exp(-dt/tau).
  function valveStep(actual, command, dt, tau, deadband) {
    need(fin(actual, command, dt, tau) && dt > 0 && tau > 0, "Invalid valve dynamics parameters.");
    deadband = fin(deadband) ? Math.max(0, deadband) : 0;
    if (Math.abs(command - actual) <= deadband) return actual;
    var a = Math.exp(-dt / tau);
    return command + (actual - command) * a;
  }

  /* ================================================================ device process models (reuse the functions above) */
  function pitModel(p, lrv, urv) { var r = pvToCurrent(p, lrv, urv); return { pv: p, I: r.I, pct: r.pct, outside: r.outside }; }
  function titModel(t, lrv, urv, R0) {
    var R = rtdResistance(t, R0 || 100), r = pvToCurrent(t, lrv, urv);
    return { t: t, R: R, I: r.I, pct: r.pct, outside: r.outside };
  }
  // DP flow: dp = dpMax (Q/Qmax)^2 at constant density. txMode "dp": transmitter sends DP (linear in DP);
  // "sqrt": transmitter extracts the square root. dcsExtract: the DCS applies square-root extraction.
  function fitModel(q, qMax, dpMax, txMode, dcsExtract, cutoffPct) {
    var f = flowToDp(q, dpMax, qMax), I = txMode === "sqrt" ? 4 + 16 * q / qMax : 4 + 16 * f.dp / dpMax;
    var frac = (I - 4) / 16, shown;
    if (dcsExtract) { var s = sqrtCurrentToFlow(I, qMax, cutoffPct || 0); shown = s.flow; }
    else shown = frac * qMax;
    var correct = (txMode === "dp") === !!dcsExtract;
    return { q: q, dp: f.dp, dpPct: f.dpPct, I: I, dcsFlow: shown, configOk: correct,
             issue: correct ? null : (txMode === "dp" ? "missing" : "double") };
  }
  // Hydrostatic level (open tank, transmitter at the HP tap): calibrated with rhoCal; actual liquid rhoActual.
  function litModel(h, hMax, rhoActual, rhoCal, g) {
    g = fin(g) ? g : 9.80665;
    need(fin(h, hMax, rhoActual, rhoCal) && hMax > 0 && rhoActual > 0 && rhoCal > 0, "Enter positive range and densities.");
    var cal = level({ mode: "open", dp: 0, rhoL: rhoCal, hMax: hMax, g: g });
    var dp = hydrostatic(rhoActual, Math.max(0, h), g), I = pvToCurrent(dp, cal.lrv, cal.urv).I;
    return { h: h, dp: dp, lrv: cal.lrv, urv: cal.urv, I: I, indicated: currentToPv(I, 0, hMax).pv, pct: (I - 4) / 16 * 100 };
  }

  root.InstCalc = {
    pvToCurrent: pvToCurrent, currentToPv: currentToPv, sqrtCurrentToFlow: sqrtCurrentToFlow,
    loopBudget: loopBudget, resistorSignal: resistorSignal, ohmsLaw: ohmsLaw, NE43: NE43, diagnose: diagnose,
    P_UNITS: P_UNITS, pConvert: pConvert, gaugeToAbs: gaugeToAbs, absToGauge: absToGauge, hydrostatic: hydrostatic, rangeInfo: rangeInfo,
    CVD: CVD, rtdResistance: rtdResistance, rtdTemperature: rtdTemperature,
    Q_UNITS: Q_UNITS, M_UNITS: M_UNITS, qConvert: qConvert, mConvert: mConvert, dpToFlow: dpToFlow, flowToDp: flowToDp,
    level: level, valveCommand: valveCommand, inherent: inherent, simulateLoop: simulateLoop, loopMetrics: loopMetrics,
    aiModule: aiModule, calibration: calibration, asFound: asFound, loopCheck: loopCheck, valveStep: valveStep,
    pitModel: pitModel, titModel: titModel, fitModel: fitModel, litModel: litModel
  };
})(typeof window !== "undefined" ? window : this);

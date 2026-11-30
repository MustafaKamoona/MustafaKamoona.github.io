/* Engineering calculation library for the Engineering Tools page.
   Pure functions, no DOM access. Exposed as window.EngCalc.
   Units are stated per function. All results are idealised textbook relationships
   for educational use; they are not certified engineering assessments.
   Verified by tests/engcalc.test.html against independently computed references. */
(function (root) {
  "use strict";
  var SQRT3 = Math.sqrt(3), SQRT2 = Math.sqrt(2);

  function fail(msg) { var e = new Error(msg); e.userError = true; throw e; }
  function need(cond, msg) { if (!cond) fail(msg); }
  function finite() { for (var i = 0; i < arguments.length; i++) if (!isFinite(arguments[i])) return false; return true; }

  /* ---------------------------------------------------------------- Tool 1
     Balanced three-phase system. V = line-to-line RMS voltage [V], I = line current [A],
     P [kW], Q [kvar], S [kVA]. Load (consumer) sign convention:
     lagging PF (inductive) -> Q > 0 absorbed; leading PF (capacitive) -> Q < 0.
     mode: "VIpf" | "VPpf" | "VSpf" | "VPQ" | "VIP"
     character: "lag" | "lead" (ignored for VPQ, where Q carries the sign). */
  function threePhase(mode, x) {
    var V = +x.V, I = +x.I, P = +x.P, Q = +x.Q, S = +x.S, pf = +x.pf;
    var lead = x.character === "lead";
    need(finite(V) && V > 0, "Line-to-line voltage must be a positive number.");
    var usesPf = mode === "VIpf" || mode === "VPpf" || mode === "VSpf";
    if (usesPf) need(finite(pf) && pf > 0 && pf <= 1, "Power factor must be greater than 0 and at most 1.");
    switch (mode) {
      case "VIpf":
        need(finite(I) && I >= 0, "Line current must be zero or positive.");
        S = SQRT3 * V * I / 1000; P = S * pf; break;
      case "VPpf":
        need(finite(P) && P >= 0, "Active power must be zero or positive in this mode.");
        S = P / pf; break;
      case "VSpf":
        need(finite(S) && S >= 0, "Apparent power must be zero or positive.");
        P = S * pf; break;
      case "VPQ":
        need(finite(P, Q), "Enter numeric P and Q.");
        S = Math.sqrt(P * P + Q * Q);
        need(S > 0, "P and Q cannot both be zero.");
        pf = Math.abs(P) / S; break;
      case "VIP":
        need(finite(I, P) && I > 0 && P >= 0, "Current must be positive and active power zero or positive.");
        S = SQRT3 * V * I / 1000;
        need(P <= S * (1 + 1e-12), "Active power cannot exceed apparent power √3·V·I = " + S.toFixed(3) + " kVA.");
        P = Math.min(P, S); pf = S > 0 ? P / S : 1; break;
      default: fail("Unknown input combination.");
    }
    if (mode !== "VPQ") {
      var qmag = Math.sqrt(Math.max(S * S - P * P, 0));
      Q = lead ? -qmag : qmag;
    }
    I = S * 1000 / (SQRT3 * V);
    var phi = Math.atan2(Q, P) * 180 / Math.PI;
    var character = Math.abs(Q) < 1e-12 * Math.max(1, S) ? "unity" : (Q > 0 ? "lagging" : "leading");
    if (mode === "VPQ" && P < 0) character += " (P < 0: net export)";
    return { V: V, VLN: V / SQRT3, I: I, P: P, Q: Q, S: S, pf: pf, phiDeg: phi, Sphase: S / 3, character: character };
  }

  /* ---------------------------------------------------------------- Tool 2
     Per-unit system. Sbase [MVA]; Vbase [kV] (line-to-line for "3ph", circuit voltage for "1ph").
     Ibase [A], Zbase [Ω]. */
  function puBases(system, Sbase, Vbase) {
    need(finite(Sbase, Vbase) && Sbase > 0 && Vbase > 0, "Base power and base voltage must be positive.");
    if (system === "3ph") {
      return { system: system, Sbase: Sbase, Vbase: Vbase, VbaseLN: Vbase / SQRT3,
               Ibase: Sbase * 1e6 / (SQRT3 * Vbase * 1e3), Zbase: Vbase * Vbase / Sbase, Ybase: Sbase / (Vbase * Vbase) };
    }
    if (system === "1ph") {
      return { system: system, Sbase: Sbase, Vbase: Vbase, Ibase: Sbase * 1e6 / (Vbase * 1e3), Zbase: Vbase * Vbase / Sbase,
               Ybase: Sbase / (Vbase * Vbase) };
    }
    fail("System must be single-phase or three-phase.");
  }
  /* quantity: "V_LL" [kV] (3ph), "V_LN" [kV] (3ph), "V" [kV] (1ph), "I" [A], "Z" [Ω], "S" [MVA, MW or Mvar]
     direction: "toPu" | "fromPu" */
  function puConvert(bases, quantity, value, direction) {
    need(finite(value), "Enter a numeric value.");
    var base;
    switch (quantity) {
      case "V_LL": need(bases.system === "3ph", "Line-to-line voltage applies to three-phase bases."); base = bases.Vbase; break;
      case "V_LN": need(bases.system === "3ph", "Phase-to-neutral voltage applies to three-phase bases."); base = bases.VbaseLN; break;
      case "V": base = bases.Vbase; break;
      case "I": base = bases.Ibase; break;
      case "Z": base = bases.Zbase; break;
      case "S": base = bases.Sbase; break;
      default: fail("Unknown quantity.");
    }
    return direction === "toPu" ? value / base : value * base;
  }
  /* Change of base for a per-unit impedance. */
  function puChangeBase(zpuOld, SOld, VOld, SNew, VNew) {
    need(finite(zpuOld, SOld, VOld, SNew, VNew) && SOld > 0 && VOld > 0 && SNew > 0 && VNew > 0, "All bases must be positive.");
    return zpuOld * (VOld / VNew) * (VOld / VNew) * (SNew / SOld);
  }

  /* ---------------------------------------------------------------- Tool 3
     Voltage compliance. nominal and measured on the same basis (e.g. both L-L RMS for AC,
     both pole-to-pole for DC). lo/hi in pu. */
  function compliance(nominal, measured, lo, hi) {
    need(finite(nominal, measured, lo, hi), "Enter numeric values.");
    need(nominal > 0, "Nominal voltage must be positive.");
    need(measured >= 0, "Measured voltage cannot be negative (use magnitudes).");
    need(lo > 0 && hi > lo, "Limits must satisfy 0 < lower < upper.");
    var pu = measured / nominal;
    var dLo = pu - lo, dHi = hi - pu;
    var status = pu < lo ? "below" : (pu > hi ? "above" : "within");
    var nearest = dLo <= dHi ? "lower" : "upper";
    var margin = Math.min(dLo, dHi);           // negative when outside the band
    return { pu: pu, deviationPct: (pu - 1) * 100, status: status, nearestLimit: nearest,
             marginPu: margin, marginV: margin * nominal, bandContainsNominal: lo <= 1 && hi >= 1 };
  }

  /* ---------------------------------------------------------------- Tool 4
     Idealised three-phase two-level VSC. Generator convention at the AC terminals:
     P > 0 = power delivered from DC side to AC grid (inverting), P < 0 = AC -> DC (rectifying);
     Q > 0 = reactive power injected into the AC grid. Srated [kVA], VLL [V], P [kW], Q [kvar],
     Vdc [V], eta = constant efficiency (0 < eta <= 1) applied to active power only.
     Pdc > 0 = power drawn from the DC side. */
  function converter(x) {
    var Sr = +x.Srated, V = +x.VLL, P = +x.P, Q = +x.Q, Vdc = +x.Vdc, eta = +x.eta;
    need(finite(Sr, V, P, Q, Vdc, eta), "Enter numeric values for all fields.");
    need(Sr > 0 && V > 0 && Vdc > 0, "Rating, AC voltage and DC voltage must be positive.");
    need(eta > 0 && eta <= 1, "Efficiency must be greater than 0 and at most 100 %.");
    var S = Math.sqrt(P * P + Q * Q);
    var Iac = S * 1000 / (SQRT3 * V);
    var Irated = Sr * 1000 / (SQRT3 * V);
    var Pdc = P >= 0 ? P / eta : P * eta;
    var losses = P >= 0 ? Pdc - P : -P + Pdc;   // both expressions are >= 0
    return {
      S: S, Iac: Iac, Irated: Irated, loading: S / Sr, pf: S > 0 ? Math.abs(P) / S : 1,
      PmaxAtQ: Math.abs(Q) <= Sr ? Math.sqrt(Sr * Sr - Q * Q) : NaN,
      QmaxAtP: Math.abs(P) <= Sr ? Math.sqrt(Sr * Sr - P * P) : NaN,
      Pdc: Pdc, Idc: Pdc * 1000 / Vdc, losses: losses,
      VdcMinSPWM: 2 * SQRT2 * V / SQRT3, VdcMinSVPWM: SQRT2 * V,
      withinRating: S <= Sr * (1 + 1e-12),
      direction: P > 0 ? "DC → AC (inverting)" : (P < 0 ? "AC → DC (rectifying)" : "no active power")
    };
  }

  /* ---------------------------------------------------------------- complex helpers & roots */
  function C(re, im) { return { re: re, im: im || 0 }; }
  function cadd(a, b) { return C(a.re + b.re, a.im + b.im); }
  function csub(a, b) { return C(a.re - b.re, a.im - b.im); }
  function cmul(a, b) { return C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re); }
  function cdiv(a, b) { var d = b.re * b.re + b.im * b.im; return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); }
  function cabs(a) { return Math.hypot(a.re, a.im); }

  /* Roots of a real polynomial, coefficients highest power first (Durand–Kerner + polish). */
  function polyRoots(coef) {
    while (coef.length > 1 && coef[0] === 0) coef = coef.slice(1);
    var n = coef.length - 1;
    if (n < 1) return [];
    var a = coef.map(function (c) { return c / coef[0]; });
    if (n === 1) return [C(-a[1])];
    if (n === 2) {
      var disc = a[1] * a[1] - 4 * a[2];
      if (disc >= 0) {
        var q = -0.5 * (a[1] + (a[1] >= 0 ? 1 : -1) * Math.sqrt(disc));
        var r1 = q, r2 = q !== 0 ? a[2] / q : 0;
        return [C(r1), C(r2)].sort(function (x, y) { return y.re - x.re; });
      }
      return [C(-a[1] / 2, Math.sqrt(-disc) / 2), C(-a[1] / 2, -Math.sqrt(-disc) / 2)];
    }
    function p(z) { var v = C(1); for (var i = 1; i <= n; i++) v = cadd(cmul(v, z), C(a[i])); return v; }
    var R = 1; for (var k = 1; k <= n; k++) R = Math.max(R, 1 + Math.abs(a[k]));
    var z = []; var seed = C(0.4, 0.9);
    for (var i = 0; i < n; i++) { var w = C(1); for (var j = 0; j < i; j++) w = cmul(w, seed); z.push(C(w.re * R * 0.5, w.im * R * 0.5)); }
    for (var it = 0; it < 500; it++) {
      var delta = 0;
      for (i = 0; i < n; i++) {
        var den = C(1);
        for (j = 0; j < n; j++) if (j !== i) den = cmul(den, csub(z[i], z[j]));
        var step = cdiv(p(z[i]), den);
        z[i] = csub(z[i], step);
        delta = Math.max(delta, cabs(step));
      }
      if (delta < 1e-14 * R) break;
    }
    return z.map(function (r) { return Math.abs(r.im) < 1e-10 * Math.max(1, cabs(r)) ? C(r.re) : r; })
            .sort(function (x, y) { return y.re - x.re || y.im - x.im; });
  }

  /* ---------------------------------------------------------------- Tool 5
     PI control of a first-order plant G(s) = K / (tau s + 1).
     Continuous PI: C(s) = Kp + Ki/s.
     Discrete option: zero-order-hold plant, sample time Ts, backward-Euler PI
     C(z) = ((Kp + Ki Ts) z - Kp) / (z - 1), optional one-sample computation delay z^-d. */
  function piDesign(K, tau, Tcl) {
    need(finite(K, tau, Tcl) && K > 0 && tau > 0 && Tcl > 0, "K, τ and the desired closed-loop time constant must be positive.");
    var Kp = tau / (K * Tcl);
    return { Kp: Kp, Ki: Kp / tau };
  }
  function rlPlant(R, L) {
    need(finite(R, L) && R > 0 && L > 0, "R and L must be positive.");
    return { K: 1 / R, tau: L / R };
  }
  function piAnalyse(o) {
    var K = +o.K, tau = +o.tau, Kp = +o.Kp, Ki = +o.Ki, mode = o.mode || "continuous";
    need(finite(K, tau, Kp, Ki) && K > 0 && tau > 0, "Plant gain K and time constant τ must be positive.");
    need(Kp >= 0 && Ki >= 0, "This assistant supports non-negative Kp and Ki only.");
    var res = { mode: mode, K: K, tau: tau, Kp: Kp, Ki: Ki };
    if (mode === "continuous") {
      var cp = [tau, 1 + K * Kp, K * Ki];
      res.charPoly = cp;
      res.poles = polyRoots(cp.slice());
      res.stable = res.poles.every(function (r) { return r.re < -1e-12; });
      if (Ki > 0) {
        res.wn = Math.sqrt(K * Ki / tau);
        res.zeta = (1 + K * Kp) / (2 * Math.sqrt(tau * K * Ki));
        res.zero = Kp > 0 ? -Ki / Kp : null;
      }
    } else {
      var Ts = +o.Ts, d = +o.delay || 0;
      need(finite(Ts) && Ts > 0, "Sampling time must be positive.");
      need(d === 0 || d === 1, "Delay must be 0 or 1 sample.");
      var a = Math.exp(-Ts / tau), b = K * (1 - a), k1 = b * (Kp + Ki * Ts), k0 = -b * Kp;
      var cpz = d === 0 ? [1, k1 - 1 - a, a + k0] : [1, -(1 + a), a + k1, k0];
      res.Ts = Ts; res.delay = d; res.a = a; res.b = b; res.charPoly = cpz;
      res.poles = polyRoots(cpz.slice());
      res.stable = res.poles.every(function (r) { return cabs(r) < 1 - 1e-12; });
      res.maxPoleMag = Math.max.apply(null, res.poles.map(cabs));
    }
    return res;
  }
  /* Unit-step reference response. Returns {t[], y[], u[]} and metrics. */
  function piStep(o, tEnd, nPts) {
    var K = +o.K, tau = +o.tau, Kp = +o.Kp, Ki = +o.Ki, mode = o.mode || "continuous";
    var t = [], y = [], u = [];
    if (mode === "continuous") {
      var N = Math.max(400, nPts || 2000), h = tEnd / N, x = 0, xi = 0;
      var f = function (x, xi) { var e = 1 - x, uu = Kp * e + xi; return [(K * uu - x) / tau, Ki * e]; };
      for (var k = 0; k <= N; k++) {
        t.push(k * h); y.push(x); u.push(Kp * (1 - x) + xi);
        var k1 = f(x, xi), k2 = f(x + h / 2 * k1[0], xi + h / 2 * k1[1]),
            k3 = f(x + h / 2 * k2[0], xi + h / 2 * k2[1]), k4 = f(x + h * k3[0], xi + h * k3[1]);
        x += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
        xi += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
      }
    } else {
      var Ts = +o.Ts, d = +o.delay || 0, a = Math.exp(-Ts / tau), b = K * (1 - a);
      var steps = Math.min(20000, Math.ceil(tEnd / Ts)), yk = 0, uPrev = 0, ePrev = 0, uApplied = 0;
      for (var n = 0; n <= steps; n++) {
        var e = 1 - yk;
        var uk = uPrev + (Kp + Ki * Ts) * e - Kp * ePrev;
        var ua = d === 1 ? uApplied : uk;
        t.push(n * Ts); y.push(yk); u.push(ua);
        yk = a * yk + b * ua;
        uApplied = uk; uPrev = uk; ePrev = e;
      }
    }
    return { t: t, y: y, u: u, metrics: stepMetrics(t, y, u) };
  }
  function stepMetrics(t, y, u) {
    var n = y.length, yf = y[n - 1], peak = -Infinity, uPeak = 0, t10 = null, t90 = null, ts = 0;
    for (var i = 0; i < n; i++) {
      if (y[i] > peak) peak = y[i];
      if (Math.abs(u[i]) > Math.abs(uPeak)) uPeak = u[i];
      if (t10 === null && y[i] >= 0.1) t10 = t[i];
      if (t90 === null && y[i] >= 0.9) t90 = t[i];
      if (Math.abs(y[i] - 1) > 0.02) ts = i + 1 < n ? t[i + 1] : NaN;
    }
    var settled = Math.abs(yf - 1) <= 0.02;
    return { final: yf, overshootPct: Math.max(0, (peak - 1) * 100), riseTime: (t10 !== null && t90 !== null) ? t90 - t10 : NaN,
             settlingTime: settled ? ts : NaN, uPeak: uPeak };
  }

  root.EngCalc = { threePhase: threePhase, puBases: puBases, puConvert: puConvert, puChangeBase: puChangeBase,
    compliance: compliance, converter: converter, polyRoots: polyRoots, piDesign: piDesign, rlPlant: rlPlant,
    piAnalyse: piAnalyse, piStep: piStep, stepMetrics: stepMetrics, cabs: cabs };
})(typeof window !== "undefined" ? window : this);

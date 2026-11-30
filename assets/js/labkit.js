/* Lab kit: shared visual building blocks for the instrument simulators and workbench.
   Drawing helpers return SVG markup strings; no calculations here (see instcalc.js / loopsim.js). */
(function (root) {
  "use strict";
  var NE43 = root.InstCalc ? root.InstCalc.NE43 : { open: 0.5, failLow: 3.6, measLow: 3.8, measHigh: 20.5, failHigh: 21, implausible: 24 };
  var reduced = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function fmt(x, d) {
    if (typeof x !== "number" || !isFinite(x)) return "—";
    if (d === undefined) { var a = Math.abs(x); d = a === 0 ? 0 : a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : 3; }
    if (Math.abs(x) < 0.5 * Math.pow(10, -d)) x = 0;
    return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function badge(kind, text) {
    var icon = kind === "ok" ? "✓" : kind === "warn" ? "!" : kind === "info" ? "i" : "✕";
    return '<span class="status ' + kind + '"><span aria-hidden="true">' + icon + "</span>" + esc(text) + "</span>";
  }

  /* 4–20 mA gauge, 0–24 mA scale with NE43 bands */
  function gauge(I) {
    var W = 460, l = 16, w = W - 32, x = function (v) { return l + Math.max(0, Math.min(24, v)) / 24 * w; }, s = "";
    [[0, NE43.failLow, "g-fail", "fault"], [NE43.failLow, NE43.measLow, "g-gap", ""], [NE43.measLow, 4, "g-sat", ""], [4, 20, "g-meas", "4–20 mA"],
     [20, NE43.measHigh, "g-sat", ""], [NE43.measHigh, NE43.failHigh, "g-gap", ""], [NE43.failHigh, 24, "g-fail", "fault"]].forEach(function (b) {
      s += '<rect class="' + b[2] + '" x="' + x(b[0]) + '" y="22" width="' + (x(b[1]) - x(b[0])) + '" height="16"/>';
      if (b[3]) s += '<text x="' + (x(b[0]) + x(b[1])) / 2 + '" y="34" text-anchor="middle" class="g-l">' + b[3] + "</text>";
    });
    [0, 4, 8, 12, 16, 20, 24].forEach(function (v) { s += '<line class="g-t" x1="' + x(v) + '" x2="' + x(v) + '" y1="38" y2="44"/><text x="' + x(v) + '" y="56" text-anchor="middle">' + v + "</text>"; });
    s += '<path class="g-ptr" d="M' + x(I) + ',20 l-7,-12 h14 z"/><text x="' + x(I) + '" y="7" text-anchor="middle" class="g-v">' + fmt(I, 2) + " mA</text>";
    return '<svg class="gauge" viewBox="0 -10 ' + W + ' 72" role="img" aria-label="Loop current ' + fmt(I, 2) + ' mA on a 0–24 mA scale">' + s + "</svg>";
  }

  /* Rolling trend chart: two series (true process value and value shown in the PLC/DCS) on one axis */
  function Trend(el, opts) {
    this.el = el; this.max = opts.max || 120; this.a = []; this.b = []; this.lo = opts.lo; this.hi = opts.hi; this.unit = opts.unit || "";
    this.labels = opts.labels || ["Process value", "PLC/DCS value"];
  }
  Trend.prototype.range = function (lo, hi, unit) { this.lo = lo; this.hi = hi; if (unit !== undefined) this.unit = unit; };
  Trend.prototype.push = function (a, b) { this.a.push(a); this.b.push(b); if (this.a.length > this.max) { this.a.shift(); this.b.shift(); } this.draw(); };
  Trend.prototype.clear = function () { this.a = []; this.b = []; this.draw(); };
  Trend.prototype.draw = function () {
    var W = 460, H = 170, m = { l: 46, r: 10, t: 10, b: 24 }, iw = W - m.l - m.r, ih = H - m.t - m.b, lo = this.lo, hi = this.hi, self = this;
    var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    var X = function (i) { return m.l + i / (self.max - 1) * iw; }, Y = function (v) { return m.t + (hi - Math.max(lo, Math.min(hi, v))) / (hi - lo) * ih; };
    var g = "";
    for (var k = 0; k <= 4; k++) { var v = this.lo + (this.hi - this.lo) * k / 4; g += '<line class="gridline" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (m.l - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + fmt(v) + "</text>"; }
    function path(arr) { var d = ""; arr.forEach(function (v, i) { if (isFinite(v)) d += (d ? "L" : "M") + X(i + self.max - arr.length).toFixed(1) + "," + Y(v).toFixed(1); }); return d; }
    this.el.innerHTML = '<svg class="trend" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Trend of the last ' + this.a.length + ' samples">' + g +
      '<path class="pl s2 dash" d="' + path(this.a) + '"/><path class="pl s1" d="' + path(this.b) + '"/>' +
      '<text x="' + (W - m.r) + '" y="' + (H - 6) + '" text-anchor="end">now →</text><text x="' + m.l + '" y="' + (H - 6) + '">' + esc(this.unit) + "</text></svg>" +
      '<p class="legend-inline"><i class="k dash2"></i>' + esc(this.labels[0]) + ' <i class="k"></i>' + esc(this.labels[1]) + "</p>";
  };

  /* ---------- instrument drawings (stroke/fill via CSS classes, scalable) ---------- */
  var D = {};
  // two-wire transmitter: round electronics housing with display window, sensor module, process connection
  D.transmitter = function (x, y, tag, value, opt) {
    opt = opt || {};
    return '<g class="dev tx" transform="translate(' + x + "," + y + ')">' +
      '<rect x="-34" y="-26" width="68" height="52" rx="26" class="dv-house"/>' +
      '<circle cx="0" cy="0" r="17" class="dv-window"/>' +
      '<text x="0" y="5" text-anchor="middle" class="dv-lcd">' + esc(value || "") + "</text>" +
      '<rect x="34" y="-10" width="12" height="20" rx="3" class="dv-gland"/>' +
      '<rect x="-14" y="26" width="28" height="22" class="dv-body"/>' +
      (opt.dp ? '<rect x="-30" y="48" width="60" height="14" rx="3" class="dv-flange"/><text x="-22" y="76" class="dv-port">H</text><text x="16" y="76" class="dv-port">L</text>'
              : '<rect x="-7" y="48" width="14" height="14" class="dv-flange"/>') +
      '<g class="tagb" transform="translate(-62,-28)"><circle r="17" class="isa-b"/><text y="-1" text-anchor="middle" class="isa-bt">' + esc(tag.split("-")[0]) + '</text><text y="11" text-anchor="middle" class="isa-bn">' + esc(tag.split("-")[1] || "") + "</text></g></g>";
  };
  D.psu = function (x, y, V, on) {
    return '<g class="dev psu" transform="translate(' + x + "," + y + ')"><rect x="0" y="0" width="92" height="64" rx="6" class="dv-box"/>' +
      '<text x="46" y="24" text-anchor="middle" class="dv-t">24 VDC</text><text x="46" y="40" text-anchor="middle" class="dv-s">' + fmt(V, 1) + ' V set</text>' +
      '<circle cx="14" cy="52" r="5" class="led ' + (on ? "on" : "") + '"/><text x="24" y="56" class="dv-s">DC OK</text>' +
      '<text x="80" y="14" class="dv-term">+</text><text x="80" y="60" class="dv-term">−</text></g>';
  };
  D.aiCard = function (x, y, sys, tag, display, unit, alarm) {
    return '<g class="dev ai" transform="translate(' + x + "," + y + ')"><rect x="0" y="0" width="120" height="96" rx="6" class="dv-box"/>' +
      '<rect x="0" y="0" width="120" height="18" rx="6" class="dv-band"/><text x="60" y="13" text-anchor="middle" class="dv-bt">' + esc(sys) + " · " + esc(tag) + "</text>" +
      '<rect x="10" y="26" width="100" height="36" rx="4" class="dv-screen' + (alarm ? " alarm" : "") + '"/>' +
      '<text x="60" y="49" text-anchor="middle" class="dv-val">' + esc(display) + '</text><text x="60" y="76" text-anchor="middle" class="dv-s">' + esc(unit) + "</text>" +
      '<text x="60" y="90" text-anchor="middle" class="dv-s">AI · 250 Ω input</text></g>';
  };
  D.pipe = function (x1, y, x2, h, cls) { return '<rect x="' + x1 + '" y="' + (y - h / 2) + '" width="' + (x2 - x1) + '" height="' + h + '" class="pipe-b ' + (cls || "") + '"/>'; };
  D.flowDots = function (x1, y, x2, h, speed, id) {
    if (speed <= 0) return "";
    var dur = Math.max(0.35, 6 / speed).toFixed(2), s = '<g class="flow-dots" clip-path="url(#' + id + ')">';
    for (var i = 0; i < 9; i++) s += '<circle cx="' + (x1 + i * (x2 - x1) / 9) + '" cy="' + (y + ((i % 3) - 1) * h / 4) + '" r="3.2" style="animation-duration:' + dur + 's"/>';
    return '<clipPath id="' + id + '"><rect x="' + x1 + '" y="' + (y - h / 2) + '" width="' + (x2 - x1) + '" height="' + h + '"/></clipPath>' + s + "</g>";
  };
  // signal wire with moving charge markers (conceptual: shows that current flows, speed ~ current)
  D.wire = function (d, live, mA) {
    var dur = mA > 0 ? Math.max(0.6, 24 / mA).toFixed(2) : 0;
    return '<path d="' + d + '" class="sig-wire"/>' + (live ? '<path d="' + d + '" class="sig-live" style="animation-duration:' + dur + 's"/>' : "");
  };

  root.LabKit = { fmt: fmt, esc: esc, badge: badge, gauge: gauge, Trend: Trend, D: D, reduced: reduced };
})(typeof window !== "undefined" ? window : this);

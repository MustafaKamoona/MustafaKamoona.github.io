/* 24 VDC instrument-loop simulator — interactive SVG editor. Solver: loopsim.js.
   Circuits stay in the browser; saving downloads a JSON file to the visitor's own device. */
(function () {
  "use strict";
  var L = window.LoopSim, root = document.getElementById("loopsim");
  if (!L || !root) return;
  var NS = "http://www.w3.org/2000/svg", BW = 150, BH = 84, GW = 70, GH = 56;
  var svg = root.querySelector("svg.ls-canvas"), props = root.querySelector(".ls-props"), out = root.querySelector(".ls-results");
  var state = { c: L.normalize(L.examples.correct()), sel: null, pending: null, drag: null, res: null, counter: 1 };

  var UNITS = { V: "V", R: "Ω", W: "W", length: "m", ohmPerKm: "Ω/km (per conductor)", Vdrop: "V", vmin: "V", vmax: "V", satLow: "mA", satHigh: "mA", burden: "Ω" };
  var LABELS = { tag: "Tag", V: "Supply voltage", kind: "Type", lrv: "LRV", urv: "URV", unit: "Unit", pv: "Process value", vmin: "Minimum operating voltage",
    vmax: "Maximum voltage", satLow: "Low saturation", satHigh: "High saturation", hart: "HART device", system: "System", R: "Resistance", W: "Power rating",
    length: "Cable length", ohmPerKm: "Conductor resistance", Vdrop: "Fixed voltage drop", mode: "Mode", burden: "Ammeter burden",
    output: "Transmitter output (linear or DP for flow)", alarm: "Fault / alarm state", alarmLow: "Low alarm current", alarmHigh: "High alarm current",
    extract: "Square-root extraction in the AI" };
  UNITS.alarmLow = "mA"; UNITS.alarmHigh = "mA";
  var KINDNAME = { P: "Pressure (PIT)", T: "Temperature (TIT)", F: "Flow (FIT)", L: "Level (LIT)" };

  function el(name, attrs, parent, text) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function fmt(x, d) {
    if (typeof x !== "number" || !isFinite(x)) return "—";
    if (Math.abs(x) < 0.5 * Math.pow(10, -d)) x = 0;            // avoid "−0.00"
    return x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function comp(id) { return state.c.components.filter(function (c) { return c.id === id; })[0]; }
  function size(c) { return c.type === "gnd" ? [GW, GH] : [BW, BH]; }
  function termPos(c, t) {
    if (c.type === "gnd") return { x: c.x + GW / 2, y: c.y, dx: 0, dy: -1 };
    return t === "p" ? { x: c.x, y: c.y + BH / 2, dx: -1, dy: 0 } : { x: c.x + BW, y: c.y + BH / 2, dx: 1, dy: 0 };
  }
  function wirePath(a, b) {
    var o = 20, ax = a.x + a.dx * o, ay = a.y + a.dy * o, bx = b.x + b.dx * o, by = b.y + b.dy * o, mx = (ax + bx) / 2;
    return "M" + a.x + "," + a.y + " L" + ax + "," + ay + " L" + mx + "," + ay + " L" + mx + "," + by + " L" + bx + "," + by + " L" + b.x + "," + b.y;
  }
  function subtitle(c) {
    var p = c.params;
    switch (c.type) {
      case "psu": return fmt(p.V, 1) + " V DC";
      case "tx": return "PV " + p.pv + " " + p.unit;
      case "ai": return p.system + " " + p.R + " Ω";
      case "res": return p.R + " Ω " + p.W + " W";
      case "cable": return p.length + " m " + fmt(L.cableR(p), 0) + " Ω";
      case "iso": return p.Vdrop + " V+" + p.R + " Ω";
      case "meter": return p.mode === "V" ? "voltmeter" : "ammeter";
      default: return "0 V reference";
    }
  }

  /* --------------------------------------------------------------- symbols */
  function icon(g, c) {
    var p = c.params, cx = 34, cy = 44;
    switch (c.type) {
      case "psu":                                   // DIN-rail supply module with output LED
        el("rect", { x: cx - 20, y: cy - 26, width: 40, height: 52, rx: 4, "class": "ic-mod" }, g);
        el("rect", { x: cx - 20, y: cy - 26, width: 40, height: 10, rx: 4, "class": "ic-band" }, g);
        el("text", { x: cx, y: cy + 4, "text-anchor": "middle", "class": "bub-t" }, g, "24V");
        el("circle", { cx: cx - 10, cy: cy + 16, r: 3.5, "class": "ic-led" + (c._on ? " on" : "") }, g);
        el("text", { x: cx - 2, y: cy + 19, "class": "ic-s" }, g, "DC");
        break;
      case "tx":                                    // two-wire transmitter: housing, display, process connection
        el("rect", { x: cx - 22, y: cy - 26, width: 44, height: 34, rx: 16, "class": "ic-house" }, g);
        el("circle", { cx: cx, cy: cy - 9, r: 11, "class": "ic-win" }, g);
        el("text", { x: cx, y: cy - 5, "text-anchor": "middle", "class": "ic-lcd" }, g, { P: "P", T: "T", F: "F", L: "L" }[p.kind] || "P");
        el("rect", { x: cx - 8, y: cy + 8, width: 16, height: 10, "class": "ic-body" }, g);
        if (p.kind === "T") el("rect", { x: cx - 3, y: cy + 18, width: 6, height: 14, rx: 2, "class": "ic-well" }, g);
        else if (p.kind === "F" || p.kind === "L") el("rect", { x: cx - 16, y: cy + 18, width: 32, height: 8, rx: 2, "class": "ic-body" }, g);
        else el("rect", { x: cx - 4, y: cy + 18, width: 8, height: 9, "class": "ic-body" }, g);
        break;
      case "ai":                                    // PLC / DCS analog-input card with channel LED
        el("rect", { x: cx - 18, y: cy - 26, width: 36, height: 54, rx: 3, "class": "ic-mod" }, g);
        el("rect", { x: cx - 18, y: cy - 26, width: 36, height: 9, rx: 3, "class": "ic-band" }, g);
        el("text", { x: cx, y: cy + 2, "text-anchor": "middle", "class": "bub-t" }, g, "AI");
        el("circle", { cx: cx - 7, cy: cy + 14, r: 3, "class": "ic-led" + (c._on ? " on" : "") }, g);
        el("text", { x: cx + 1, y: cy + 17, "class": "ic-s" }, g, p.system);
        break;
      case "res":
        el("path", { d: "M" + (cx - 22) + "," + cy + " l6,0 l4,-8 l6,16 l6,-16 l6,16 l6,-16 l4,8 l6,0", "class": "sym" }, g);
        break;
      case "cable":
        el("path", { d: "M" + (cx - 22) + "," + (cy - 5) + " c8,-10 14,10 22,0 s14,10 22,0", "class": "sym" }, g);
        el("path", { d: "M" + (cx - 22) + "," + (cy + 5) + " c8,10 14,-10 22,0 s14,-10 22,0", "class": "sym" }, g);
        break;
      case "iso":
        el("rect", { x: cx - 20, y: cy - 18, width: 40, height: 36, rx: 4, "class": "sym-box" }, g);
        el("text", { x: cx, y: cy + 5, "text-anchor": "middle", "class": "bub-t" }, g, p.kind === "barrier" ? "IS" : "ISO");
        break;
      case "meter":                                 // handheld multimeter
        el("rect", { x: cx - 17, y: cy - 26, width: 34, height: 52, rx: 6, "class": "ic-dmm" }, g);
        el("rect", { x: cx - 12, y: cy - 21, width: 24, height: 13, rx: 2, "class": "ic-win" }, g);
        el("text", { x: cx, y: cy - 11, "text-anchor": "middle", "class": "ic-lcd" }, g, p.mode === "V" ? "V" : "mA");
        el("circle", { cx: cx, cy: cy + 8, r: 7, "class": "ic-knob" }, g);
        break;
    }
  }

  /* --------------------------------------------------------------- render */
  var errIds = {}, warnIds = {};
  function render() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    el("rect", { x: 0, y: 0, width: L.CANVAS.w, height: L.CANVAS.h, "class": "ls-bg" }, svg);
    var res = state.res || {};
    var loopSet = {}; (res.loop || []).forEach(function (id) { loopSet[id] = true; });
    var psuIds = state.c.components.filter(function (c) { return c.type === "psu"; }).map(function (c) { return c.id; });
    psuIds.forEach(function (id) { loopSet[id] = true; });
    var live = res.I > 0 && isFinite(res.I) && res.status !== "error";

    var gw = el("g", { "class": "ls-wires" }, svg);
    state.c.wires.forEach(function (w) {
      var a = comp(w.from.c), b = comp(w.to.c); if (!a || !b) return;
      var d = wirePath(termPos(a, w.from.t), termPos(b, w.to.t));
      var selected = state.sel && state.sel.kind === "wire" && state.sel.id === w.id;
      var inLoop = !!(live && loopSet[w.from.c] && loopSet[w.to.c]);   // voltmeters are never in the loop list
      var hit = el("path", { d: d, "class": "wire-hit", tabindex: 0, role: "button", "aria-label": "Wire from " + a.params.tag + " " + w.from.t + " to " + b.params.tag + " " + w.to.t + ". Press Delete to remove." }, gw);
      el("path", { d: d, "class": "wire" + (selected ? " sel" : "") + (inLoop ? " live" : "") }, gw);
      hit.addEventListener("pointerdown", function (e) { e.stopPropagation(); select({ kind: "wire", id: w.id }); });
      hit.addEventListener("keydown", function (e) { if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeWire(w.id); } else if (e.key === "Enter") select({ kind: "wire", id: w.id }); });
    });

    var gc = el("g", { "class": "ls-comps" }, svg), gt = el("g", { "class": "ls-terms" });
    state.c.components.forEach(function (c) {
      var sz = size(c), selected = state.sel && state.sel.kind === "comp" && state.sel.id === c.id;
      var g = el("g", { "class": "comp t-" + c.type + (selected ? " sel" : "") + (errIds[c.id] ? " err" : warnIds[c.id] ? " warn" : ""),
                        transform: "translate(" + c.x + "," + c.y + ")", tabindex: 0, role: "button",
                        "aria-label": L.TYPES[c.type].label + " " + c.params.tag + ". Drag or use arrow keys to move; Delete to remove." }, gc);
      if (c.type === "gnd") {
        el("rect", { x: 0, y: 0, width: GW, height: GH, rx: 8, "class": "body ghost" }, g);
        el("line", { x1: GW / 2, y1: 0, x2: GW / 2, y2: 22, "class": "sym" }, g);
        el("line", { x1: 15, y1: 22, x2: GW - 15, y2: 22, "class": "sym thick" }, g);
        el("line", { x1: 23, y1: 30, x2: GW - 23, y2: 30, "class": "sym" }, g);
        el("line", { x1: 30, y1: 38, x2: GW - 30, y2: 38, "class": "sym" }, g);
        el("text", { x: GW / 2, y: 52, "text-anchor": "middle", "class": "c-sub" }, g, "0 V");
      } else {
        el("rect", { x: 0, y: 0, width: BW, height: BH, rx: 10, "class": "body" }, g);
        icon(g, c);
        el("text", { x: 66, y: 30, "class": "c-tag" }, g, String(c.params.tag).slice(0, 14));
        var typ = c.type === "tx" ? KINDNAME[c.params.kind] : L.TYPES[c.type].label;
        el("text", { x: 66, y: 47, "class": "c-type" }, g, typ.length > 14 ? typ.slice(0, 13) + "…" : typ);
        var sub = subtitle(c);
        el("text", { x: 66, y: 64, "class": "c-sub" }, g, sub.length > 13 ? sub.slice(0, 12) + "…" : sub);
      }
      if (errIds[c.id] || warnIds[c.id]) {
        var mk = el("g", { transform: "translate(" + (sz[0] - 6) + ",6)" }, g);
        el("circle", { r: 10, "class": errIds[c.id] ? "flag-e" : "flag-w" }, mk);
        el("text", { y: 4, "text-anchor": "middle", "class": "flag-t" }, mk, errIds[c.id] ? "✕" : "!");
      }
      bindComp(g, c);
      L.TYPES[c.type].terminals.forEach(function (t) {
        var tp = termPos(c, t), lx = tp.x, ly = tp.y;
        var pend = state.pending && state.pending.c === c.id && state.pending.t === t;
        var tg = el("g", { "class": "term" + (pend ? " pend" : "") + (t === "p" ? " pos" : t === "n" ? " neg" : ""), transform: "translate(" + lx + "," + ly + ")", tabindex: 0, role: "button",
                           "aria-label": c.params.tag + " terminal " + (t === "p" ? "plus" : t === "n" ? "minus" : "ground") + (pend ? " (selected — choose another terminal to connect)" : ". Press Enter to start or finish a wire.") }, gt);
        el("circle", { r: 12, "class": "t-hit" }, tg);
        el("circle", { r: 7, "class": "t-dot" }, tg);
        el("text", { x: t === "p" ? 10 : t === "n" ? -10 : 0, y: t === "g" ? -10 : -10, "text-anchor": t === "p" ? "start" : t === "n" ? "end" : "middle", "class": "t-sign" }, tg, t === "p" ? "+" : t === "n" ? "−" : "");
        var v = res.terminalV ? res.terminalV[c.id + ":" + t] : undefined;
        // voltage label outside the component body: left of "+" terminals, right of "−" terminals
        if (v !== undefined && c.type !== "gnd") el("text", { x: t === "p" ? -12 : 12, y: -12, "text-anchor": t === "p" ? "end" : "start", "class": "t-volt" }, tg, fmt(v, 2) + " V");
        tg.addEventListener("pointerdown", function (e) { e.stopPropagation(); terminalClick(c.id, t); });
        tg.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); terminalClick(c.id, t); } });
      });
    });
    svg.appendChild(gt);   // terminals above all component bodies so they stay clickable
    // loop current label
    if (res.status && isFinite(res.I)) {
      var psu = comp(psuIds[0]);
      if (psu) el("text", { x: psu.x + BW / 2, y: psu.y + BH + 22, "text-anchor": "middle", "class": "i-label" }, svg, "I = " + fmt(res.I, 2) + " mA");
    }
    if (state.pending) el("text", { x: 14, y: L.CANVAS.h - 14, "class": "hint-t" }, svg, "Wiring: choose a second terminal (or click empty space to cancel)");
  }

  /* --------------------------------------------------------------- interaction */
  function svgPoint(e) { var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
  function clampPos(c, x, y) { var sz = size(c); return [Math.round(Math.max(4, Math.min(L.CANVAS.w - sz[0] - 4, x)) / 10) * 10, Math.round(Math.max(24, Math.min(L.CANVAS.h - sz[1] - 24, y)) / 10) * 10]; }
  function bindComp(g, c) {
    g.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      var p = svgPoint(e);
      state.drag = { id: c.id, dx: p.x - c.x, dy: p.y - c.y, moved: false, pid: e.pointerId };
      select({ kind: "comp", id: c.id }, true);
    });
    g.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 50 : 10, mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (mv) { e.preventDefault(); var xy = clampPos(c, c.x + mv[0], c.y + mv[1]); c.x = xy[0]; c.y = xy[1]; select({ kind: "comp", id: c.id }, true); render(); focusComp(c.id); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeComp(c.id); }
      else if (e.key === "Enter") { select({ kind: "comp", id: c.id }); }
    });
  }
  function focusComp(id) { var gs = svg.querySelectorAll("g.comp"); state.c.components.forEach(function (c, i) { if (c.id === id && gs[i]) gs[i].focus(); }); }
  svg.addEventListener("pointermove", function (e) {
    if (!state.drag) return;
    var c = comp(state.drag.id); if (!c) return;
    var p = svgPoint(e), xy = clampPos(c, p.x - state.drag.dx, p.y - state.drag.dy);
    if (xy[0] !== c.x || xy[1] !== c.y) { c.x = xy[0]; c.y = xy[1]; state.drag.moved = true; render(); }
  });
  window.addEventListener("pointerup", function () { if (state.drag) { state.drag = null; render(); } });
  svg.addEventListener("pointerdown", function () { if (state.pending) { state.pending = null; } select(null); });

  function terminalClick(cid, t) {
    if (!state.pending) { state.pending = { c: cid, t: t }; render(); return; }
    var a = state.pending; state.pending = null;
    if (!(a.c === cid && a.t === t)) {
      var dup = state.c.wires.some(function (w) { return (w.from.c === a.c && w.from.t === a.t && w.to.c === cid && w.to.t === t) || (w.to.c === a.c && w.to.t === a.t && w.from.c === cid && w.from.t === t); });
      if (!dup) state.c.wires.push({ id: "w" + Date.now().toString(36) + (state.counter++), from: { c: a.c, t: a.t }, to: { c: cid, t: t } });
    }
    update();
  }
  function select(s, quiet) { state.sel = s; if (!quiet) render(); renderProps(); if (quiet) render(); }
  function removeWire(id) { state.c.wires = state.c.wires.filter(function (w) { return w.id !== id; }); state.sel = null; update(); }
  function removeComp(id) {
    state.c.components = state.c.components.filter(function (c) { return c.id !== id; });
    state.c.wires = state.c.wires.filter(function (w) { return w.from.c !== id && w.to.c !== id; });
    state.sel = null; update();
  }
  function addComp(type) {
    if (state.c.components.length >= L.LIMITS.components) { flash("Component limit reached (" + L.LIMITS.components + ")."); return; }
    var variantKind = null;
    if (type.indexOf(":") > 0) { variantKind = type.split(":")[1]; type = type.split(":")[0]; }
    var id; do { id = type + (state.counter++); } while (comp(id));
    var params = {}; Object.keys(L.TYPES[type].params).forEach(function (k) { params[k] = L.TYPES[type].params[k].def; });
    if (variantKind && type === "tx") Object.assign(params, L.variant(variantKind).tx);
    else if (params.tag !== undefined && type !== "gnd") params.tag = String(params.tag).replace(/\d+$/, "") + (state.c.components.filter(function (c) { return c.type === type; }).length + 1);
    var c = { id: id, type: type, x: 0, y: 0, params: params }, spot = freeSpot(c); c.x = spot[0]; c.y = spot[1];
    state.c.components.push(c); state.sel = { kind: "comp", id: id }; update();
  }
  function freeSpot(c) {
    var sz = size(c), pad = 36;
    function clear(x, y) {
      return state.c.components.every(function (o) {
        var s = size(o);
        return x + sz[0] + pad <= o.x || o.x + s[0] + pad <= x || y + sz[1] + pad <= o.y || o.y + s[1] + pad <= y;
      });
    }
    for (var y = 40; y <= L.CANVAS.h - sz[1] - 30; y += 30)
      for (var x = 40; x <= L.CANVAS.w - sz[0] - 10; x += 30)
        if (clear(x, y)) return clampPos(c, x, y);
    return clampPos(c, 40 + Math.random() * 600, 40 + Math.random() * 400);   // canvas full: overlap is unavoidable
  }
  function flash(text, kind) {
    var b = root.querySelector(".ls-flash"); b.textContent = text; b.className = "ls-flash show " + (kind || "bad");
    clearTimeout(flash.t); flash.t = setTimeout(function () { b.className = "ls-flash"; }, 6000);
  }

  /* --------------------------------------------------------------- properties panel */
  function renderProps() {
    if (!state.sel) { props.innerHTML = '<p class="hint">Select a component to edit its parameters, or a wire to delete it. Click a terminal, then another terminal, to connect them.</p>'; return; }
    if (state.sel.kind === "wire") {
      var w = state.c.wires.filter(function (x) { return x.id === state.sel.id; })[0];
      if (!w) { props.innerHTML = ""; return; }
      props.innerHTML = "<h3>Wire</h3><p>" + esc(comp(w.from.c).params.tag) + " (" + (w.from.t === "p" ? "+" : w.from.t === "n" ? "−" : "⏚") + ") → " + esc(comp(w.to.c).params.tag) + " (" + (w.to.t === "p" ? "+" : w.to.t === "n" ? "−" : "⏚") + ')</p><button class="btn" type="button" data-del>Delete wire</button>';
      props.querySelector("[data-del]").addEventListener("click", function () { removeWire(w.id); });
      return;
    }
    var c = comp(state.sel.id); if (!c) { props.innerHTML = ""; return; }
    var T = L.TYPES[c.type], html = "<h3>" + esc(T.label) + "</h3><form class=\"ls-form\" novalidate>";
    Object.keys(T.params).forEach(function (k) {
      var s = T.params[k], v = c.params[k], lab = (LABELS[k] || k) + (UNITS[k] ? ' <span class="unit">' + UNITS[k] + "</span>" : "");
      if (s.t === "num") html += '<label class="field"><span class="flabel">' + lab + '</span><input name="' + k + '" type="number" step="any" min="' + s.min + '" max="' + s.max + '" value="' + v + '"></label>';
      else if (s.t === "str") html += '<label class="field"><span class="flabel">' + lab + '</span><input name="' + k + '" type="text" maxlength="24" value="' + esc(v) + '"></label>';
      else if (s.t === "enum") html += '<label class="field"><span class="flabel">' + lab + '</span><select name="' + k + '">' + s.values.map(function (o) { return "<option" + (o === v ? " selected" : "") + ' value="' + o + '">' + esc(k === "kind" && c.type === "tx" ? KINDNAME[o] : o) + "</option>"; }).join("") + "</select></label>";
      else html += '<label class="check"><input name="' + k + '" type="checkbox"' + (v ? " checked" : "") + "> " + lab + "</label>";
    });
    html += '</form><p class="field-err" role="alert"></p><button class="btn" type="button" data-del>Delete component</button>';
    props.innerHTML = html;
    var form = props.querySelector("form"), errBox = props.querySelector(".field-err");
    form.addEventListener("input", function (e) {
      var k = e.target.name, s = T.params[k]; if (!s) return;
      var v;
      if (s.t === "num") { v = parseFloat(e.target.value); if (!isFinite(v) || v < s.min || v > s.max) { errBox.textContent = (LABELS[k] || k) + " must be between " + s.min + " and " + s.max + "."; e.target.setAttribute("aria-invalid", "true"); return; } }
      else if (s.t === "bool") v = e.target.checked; else v = e.target.value;
      var old = c.params[k]; c.params[k] = v;
      try { L.normalize(state.c); } catch (er) { c.params[k] = old; errBox.textContent = er.message; e.target.setAttribute("aria-invalid", "true"); return; }
      errBox.textContent = ""; e.target.removeAttribute("aria-invalid");
      update(true);
    });
    props.querySelector("[data-del]").addEventListener("click", function () { removeComp(c.id); });
  }

  /* --------------------------------------------------------------- solve + results */
  function badge(kind, text) { var ic = kind === "ok" ? "✓" : kind === "warning" ? "!" : kind === "info" ? "i" : "✕"; return '<span class="status ' + (kind === "warning" ? "warn" : kind === "error" ? "bad" : kind) + '"><span aria-hidden="true">' + ic + "</span>" + esc(text) + "</span>"; }
  function update(keepProps) {
    try { state.res = L.solve(state.c); } catch (e) { state.res = null; flash(e.message); }
    errIds = {}; warnIds = {};
    if (state.res) state.res.messages.forEach(function (m) { m.ids.forEach(function (id) { if (m.level === "error") errIds[id] = true; else if (m.level === "warning") warnIds[id] = true; }); });
    var on = state.res && isFinite(state.res.I) && state.res.I > 0.5;
    state.c.components.forEach(function (c) { Object.defineProperty(c, "_on", { value: (c.type === "psu") || (on && state.res.loop.indexOf(c.id) >= 0), configurable: true, enumerable: false }); });
    render(); if (!keepProps) renderProps(); renderResults();
    if (window.__guided) window.__guided.progress();
  }
  function renderResults() {
    var r = state.res; if (!r) { out.innerHTML = ""; return; }
    var head = r.status === "ok" ? badge("ok", "Loop OK") : r.status === "warning" ? badge("warning", "Loop works, with warnings") : badge("error", "Problem found");
    var list = [["Loop current", isFinite(r.I) ? fmt(r.I, 3) + " mA" : "unbounded (short)"]];
    if (r.Icommand !== undefined) list.push(["Current commanded by transmitter", fmt(r.Icommand, 3) + " mA"]);
    if (r.Rtotal !== undefined) list.push(["Total series resistance", fmt(r.Rtotal, 1) + " Ω"]);
    if (r.txVoltage !== undefined) list.push(["Transmitter terminal voltage", fmt(r.txVoltage, 2) + " V"], ["Margin above minimum", fmt(r.txMargin, 2) + " V"]);
    if (r.IlimitMA !== undefined) list.push(["Maximum current at Vmin", isFinite(r.IlimitMA) ? fmt(r.IlimitMA, 2) + " mA" : "not limited"]);
    list.push(["Voltage reference", r.reference || "supply negative terminal"]);
    var html = '<div class="out-badges">' + head + "</div>" + '<table class="data out-table"><tbody>' + list.map(function (x) { return '<tr><th scope="row">' + x[0] + '</th><td class="num">' + x[1] + "</td></tr>"; }).join("") + "</tbody></table>";
    var rd = Object.keys(r.readings);
    if (rd.length) {
      html += "<h3>Readings</h3><table class=\"data out-table\"><tbody>";
      rd.forEach(function (id) {
        var x = r.readings[id], c = comp(id), tag = esc(c ? c.params.tag : id);
        if (x.kind === "AI") html += '<tr><th scope="row">' + tag + '</th><td class="num txt">' + fmt(x.mA, 3) + " mA · " + fmt(x.V, 3) + " V · <b>" + fmt(x.pv, 3) + " " + esc(x.unit) + "</b>" + (x.diagnosis ? "<br><small>" + esc(x.diagnosis.label) + "</small>" : "") + "</td></tr>";
        else if (x.kind === "RTD") html += '<tr><th scope="row">' + tag + ' sensor</th><td class="num txt">Pt100 ' + fmt(x.R, 2) + " Ω<br><small>" + esc(x.note) + "</small></td></tr>";
        else if (x.kind === "V") html += '<tr><th scope="row">' + tag + ' (V)</th><td class="num">' + (x.value === null ? "not connected" : fmt(x.value, 3) + " V") + "</td></tr>";
        else html += '<tr><th scope="row">' + tag + ' (A)</th><td class="num">' + fmt(x.value, 3) + " mA</td></tr>";
      });
      html += "</tbody></table>";
    }
    var els = Object.keys(r.elements);
    if (els.length) {
      html += '<details><summary>Voltage drop and power per element</summary><table class="data out-table"><tbody>';
      els.forEach(function (id) { var e = r.elements[id], c = comp(id); html += '<tr><th scope="row">' + esc(c.params.tag) + '</th><td class="num">' + fmt(e.drop, 3) + " V</td><td class=\"u\">" + fmt(e.P * 1000, 1) + " mW</td></tr>"; });
      html += "</tbody></table></details>";
    }
    if (r.messages.length) {
      html += '<h3>Checks</h3><ul class="ls-msgs">' + r.messages.map(function (m) {
        return '<li class="m-' + m.level + '"><span class="m-ic" aria-hidden="true">' + (m.level === "error" ? "✕" : m.level === "warning" ? "!" : m.level === "ok" ? "✓" : "i") + '</span><span class="sr-only">' + m.level + ": </span>" + esc(m.text) + "</li>";
      }).join("") + "</ul>";
    }
    html += '<details><summary>Connections (netlist)</summary><ul class="netlist">' + state.c.wires.map(function (w) {
      var a = comp(w.from.c), b = comp(w.to.c); return "<li>" + esc(a.params.tag) + " " + (w.from.t === "p" ? "+" : w.from.t === "n" ? "−" : "⏚") + " — " + esc(b.params.tag) + " " + (w.to.t === "p" ? "+" : w.to.t === "n" ? "−" : "⏚") + "</li>";
    }).join("") + "</ul></details>";
    out.innerHTML = html;
  }

  /* --------------------------------------------------------------- toolbar: examples, files, export */
  function loadCircuit(c, note) { state.c = L.normalize(c); state.sel = null; state.pending = null; update(); if (note) flash(note, "ok"); }
  root.querySelectorAll("[data-add]").forEach(function (b) { b.addEventListener("click", function () { addComp(b.getAttribute("data-add")); }); });
  var exSel = root.querySelector("select[data-examples]");
  root.querySelector("[data-load-example]").addEventListener("click", function () { loadCircuit(L.examples[exSel.value](), "Example loaded."); });
  root.querySelector("[data-clear]").addEventListener("click", function () {
    loadCircuit({ format: L.FORMAT, version: L.VERSION, title: "", components: [{ id: "psu1", type: "psu", x: 80, y: 260, params: {} }], wires: [] }, "Canvas cleared: start by adding components.");
  });
  root.querySelector("[data-delete]").addEventListener("click", function () {
    if (!state.sel) { flash("Select a component or wire first."); return; }
    if (state.sel.kind === "wire") removeWire(state.sel.id); else removeComp(state.sel.id);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.pending) { state.pending = null; render(); } });

  function download(name, blob) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  root.querySelector("[data-save]").addEventListener("click", function () {
    download("instrument-loop.json", new Blob([L.serialize(state.c)], { type: "application/json" }));
  });
  var fileIn = root.querySelector("input[type=file]");
  root.querySelector("[data-open]").addEventListener("click", function () { fileIn.click(); });
  fileIn.addEventListener("change", function () {
    var f = fileIn.files && fileIn.files[0]; if (!f) return;
    if (f.size > L.LIMITS.bytes) { flash("File too large (max " + L.LIMITS.bytes / 1000 + " kB)."); fileIn.value = ""; return; }
    var rd = new FileReader();
    rd.onload = function () { try { loadCircuit(L.parse(String(rd.result)), "Circuit loaded from file."); } catch (e) { flash("Could not load the file: " + e.message); } fileIn.value = ""; };
    rd.readAsText(f);
  });
  var STYLE_PROPS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "font-family", "font-size", "font-weight", "text-anchor", "paint-order"];
  function exportSvgString() {
    var saved = state.sel, pend = state.pending; state.sel = null; state.pending = null; render();
    var clone = svg.cloneNode(true), src = svg.querySelectorAll("*"), dst = clone.querySelectorAll("*");
    for (var i = 0; i < src.length; i++) {
      var cs = getComputedStyle(src[i]), st = "";
      STYLE_PROPS.forEach(function (p) { var v = cs.getPropertyValue(p); if (v) st += p + ":" + v + ";"; });
      dst[i].setAttribute("style", st); dst[i].removeAttribute("class"); dst[i].removeAttribute("tabindex"); dst[i].removeAttribute("role");
    }
    clone.setAttribute("xmlns", NS); clone.setAttribute("width", L.CANVAS.w); clone.setAttribute("height", L.CANVAS.h);
    var t = document.createElementNS(NS, "text"); t.setAttribute("x", L.CANVAS.w - 12); t.setAttribute("y", L.CANVAS.h - 10); t.setAttribute("text-anchor", "end");
    t.setAttribute("style", "font: 11px sans-serif; fill: #6b7787"); t.textContent = "Educational loop diagram · mustafakamoona.github.io/lab-loop.html"; clone.appendChild(t);
    state.sel = saved; state.pending = pend; render();
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
  }
  root.querySelector("[data-export-svg]").addEventListener("click", function () { download("instrument-loop.svg", new Blob([exportSvgString()], { type: "image/svg+xml" })); });
  root.querySelector("[data-export-png]").addEventListener("click", function () {
    var img = new Image(), url = URL.createObjectURL(new Blob([exportSvgString()], { type: "image/svg+xml" }));
    img.onload = function () {
      var cv = document.createElement("canvas"); cv.width = L.CANVAS.w * 2; cv.height = L.CANVAS.h * 2;
      var ctx = cv.getContext("2d"); ctx.scale(2, 2); ctx.drawImage(img, 0, 0); URL.revokeObjectURL(url);
      cv.toBlob(function (b) { if (b) download("instrument-loop.png", b); else flash("PNG export is not supported in this browser; use SVG."); }, "image/png");
    };
    img.onerror = function () { URL.revokeObjectURL(url); flash("PNG export failed in this browser; use SVG instead."); };
    img.src = url;
  });

  window.__loopsim = { state: state, update: update, load: loadCircuit, terminalClick: terminalClick, addComp: addComp, exportSvgString: exportSvgString };

  /* --------------------------------------------------------------- guided mode (exercises verified by LoopSim.exercises[].check) */
  var gp = document.getElementById("ls-guided");
  if (gp && L.exercises) {
    var exSel = gp.querySelector("select[data-exercise]"), instSel = gp.querySelector("select[data-instrument]"), instWrap = gp.querySelector("[data-inst-wrap]");
    var objEl = gp.querySelector("[data-objective]"), stepsEl = gp.querySelector("[data-steps]"), progEl = gp.querySelector("[data-progress]");
    var ansWrap = gp.querySelector("[data-answer-wrap]"), ansIn = gp.querySelector("input[data-answer]"), ansLab = gp.querySelector("[data-answer-label]");
    var resEl = gp.querySelector("[data-result]"), active = null;
    exSel.innerHTML = L.exercises.map(function (e, i) { return '<option value="' + e.id + '">' + (i + 1) + ". " + esc(e.title) + "</option>"; }).join("");
    function cur() { return L.exercises.filter(function (e) { return e.id === exSel.value; })[0]; }
    function describe() {
      var e = cur();
      objEl.textContent = e.objective;
      stepsEl.innerHTML = e.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
      instWrap.hidden = !e.instrument;
      ansWrap.hidden = !e.answer; if (e.answer) ansLab.textContent = e.answer.label + " (" + e.answer.unit + ")";
    }
    function start() {
      var e = cur(); active = e; ansIn.value = ""; resEl.innerHTML = "";
      loadCircuit(e.initial(instSel.value), "Exercise loaded: follow the steps, then press Check.");
      gp.classList.add("running");
    }
    function itemsHtml(v, final) {
      return '<ul class="ex-items">' + v.items.map(function (i) {
        return '<li class="' + (i.ok ? "ok" : final ? "bad" : "todo") + '"><span aria-hidden="true">' + (i.ok ? "✓" : final ? "✕" : "○") + "</span>" + esc(i.text) + '<span class="sr-only">' + (i.ok ? " (done)" : " (not yet)") + "</span></li>";
      }).join("") + "</ul>";
    }
    window.__guided = { progress: function () {
      if (!active) { progEl.innerHTML = ""; return; }
      try { var v = active.check(state.c, ansIn.value); progEl.innerHTML = itemsHtml(v, false); } catch (e) { progEl.innerHTML = ""; }
    }, active: function () { return active; } };
    exSel.addEventListener("change", function () { describe(); active = null; progEl.innerHTML = ""; resEl.innerHTML = ""; gp.classList.remove("running"); });
    gp.querySelector("[data-start]").addEventListener("click", start);
    gp.querySelector("[data-reset-ex]").addEventListener("click", function () { if (active) start(); });
    ansIn.addEventListener("input", function () { window.__guided.progress(); });
    gp.querySelector("[data-check]").addEventListener("click", function () {
      if (!active) { resEl.innerHTML = badge("info", "Press Start exercise first."); return; }
      var v = active.check(state.c, ansIn.value);
      resEl.innerHTML = (v.pass ? badge("ok", "Correct: the circuit meets every requirement") : badge("error", "Not yet: see the unchecked items")) +
        itemsHtml(v, true) + (v.pass ? '<p class="ex-expl"><b>Why:</b> ' + esc(v.explanation) + "</p>" : '<p class="ex-expl">Adjust the circuit and press Check again. <button type="button" class="linkish" data-explain>Show explanation</button></p>');
      var b = resEl.querySelector("[data-explain]"); if (b) b.addEventListener("click", function () { b.parentNode.innerHTML = "<b>Explanation:</b> " + esc(v.explanation); });
    });
    // mode switch
    var modeBtns = root.querySelectorAll("[data-mode-btn]");
    Array.prototype.forEach.call(modeBtns, function (b) {
      b.addEventListener("click", function () {
        var guided = b.getAttribute("data-mode-btn") === "guided";
        Array.prototype.forEach.call(modeBtns, function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        gp.hidden = !guided; root.classList.toggle("guided", guided);
        if (!guided) { active = null; progEl.innerHTML = ""; }
      });
    });
    describe();
  }

  update();
})();

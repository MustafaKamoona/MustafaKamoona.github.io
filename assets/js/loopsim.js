/* 24 VDC instrument-loop simulator — circuit model, solver and file format.
   Pure functions (no DOM). Exposed as window.LoopSim.

   SCOPE (deliberately limited, stated to users):
   - One DC supply and at most one two-wire 4–20 mA transmitter in a single SERIES loop.
   - Linear elements: resistors, AI input resistors, cable (round-trip resistance), ideal ammeter burden.
   - Barrier / isolator: educational series model (fixed voltage drop + series resistance). This is NOT an
     intrinsic-safety entity-parameter calculation.
   - Two-wire transmitter: current source that regulates I = f(PV) only while its terminal voltage
     is at least Vmin; below that it cannot regulate and the current is limited by the loop.
   - Voltmeters are ideal (infinite impedance) and do not load the circuit.
   Branches (parallel paths), several supplies or several transmitters are reported as unsupported
   rather than solved approximately. This is not a SPICE-type simulator. */
(function (root) {
  "use strict";

  var FORMAT = "mk-instrument-loop", VERSION = 1, CANVAS = { w: 1000, h: 620 };
  var LIMITS = { components: 60, wires: 200, bytes: 200000 };

  function num(def, min, max) { return { t: "num", def: def, min: min, max: max }; }
  function str(def) { return { t: "str", def: def }; }
  function en(def, values) { return { t: "enum", def: def, values: values }; }
  function bool(def) { return { t: "bool", def: def }; }

  var TYPES = {
    psu:   { label: "24 VDC supply", terminals: ["p", "n"], polar: true,
             params: { tag: str("PSU-1"), V: num(24, 0, 60) } },
    tx:    { label: "2-wire transmitter", terminals: ["p", "n"], polar: true,
             params: { tag: str("PIT-101"), kind: en("P", ["P", "T", "F", "L"]), lrv: num(0, -1e6, 1e6), urv: num(10, -1e6, 1e6),
                       unit: str("bar"), pv: num(5, -1e6, 1e6), vmin: num(10.5, 0, 60), vmax: num(42, 1, 100),
                       satLow: num(3.8, 3, 4), satHigh: num(20.5, 20, 23), hart: bool(false),
                       output: en("linear", ["linear", "dp"]), alarm: en("none", ["none", "low", "high"]),
                       alarmLow: num(3.6, 3, 4), alarmHigh: num(21, 20, 23) } },
    ai:    { label: "Analog input", terminals: ["p", "n"], polar: true,
             params: { tag: str("AI-01"), system: en("PLC", ["PLC", "DCS"]), R: num(250, 0, 100000), lrv: num(0, -1e6, 1e6), urv: num(10, -1e6, 1e6), unit: str("bar"), extract: bool(false) } },
    res:   { label: "Resistor", terminals: ["p", "n"], polar: false,
             params: { tag: str("R1"), R: num(250, 0, 1e6), W: num(0.25, 0.001, 100) } },
    cable: { label: "Cable (loop)", terminals: ["p", "n"], polar: false,
             params: { tag: str("CBL-1"), length: num(300, 0, 100000), ohmPerKm: num(36.7, 0, 10000) } },
    iso:   { label: "Barrier / isolator", terminals: ["p", "n"], polar: true,
             params: { tag: str("IS-1"), kind: en("barrier", ["barrier", "isolator"]), Vdrop: num(0.9, 0, 30), R: num(340, 0, 10000) } },
    meter: { label: "Multimeter", terminals: ["p", "n"], polar: true,
             params: { tag: str("DMM"), mode: en("V", ["V", "A"]), burden: num(0, 0, 1000) } },
    gnd:   { label: "Ground / 0 V reference", terminals: ["g"], polar: false, params: { tag: str("GND") } }
  };

  function err(msg) { var e = new Error(msg); e.userError = true; return e; }
  function cableR(p) { return p.length / 1000 * p.ohmPerKm * 2; }   // round trip (both conductors)
  function seriesR(c) {
    var p = c.params;
    switch (c.type) {
      case "res": return p.R; case "ai": return p.R; case "cable": return cableR(p);
      case "iso": return p.R; case "meter": return p.mode === "A" ? p.burden : 0; default: return 0;
    }
  }
  // Transmitter output command. output "linear": I linear in PV. output "dp": PV is a flow and the
  // transmitter sends differential pressure, I = 4 + 16 (Q/Qspan)^2 (no square-root extraction in the device).
  // alarm "low"/"high": the device drives its configured failure current (e.g. NAMUR NE43 levels).
  function txCommand(p) {
    if (p.alarm === "low") return { raw: p.alarmLow, I: p.alarmLow, saturated: false, alarm: "low" };
    if (p.alarm === "high") return { raw: p.alarmHigh, I: p.alarmHigh, saturated: false, alarm: "high" };
    var frac = (p.pv - p.lrv) / (p.urv - p.lrv);
    if (p.output === "dp") frac = frac > 0 ? frac * frac : frac;
    var raw = 4 + 16 * frac;
    return { raw: raw, I: Math.min(p.satHigh, Math.max(p.satLow, raw)), saturated: raw < p.satLow || raw > p.satHigh, alarm: null };
  }
  function aiValue(p, mA) {
    var frac = (mA - 4) / 16;
    if (p.extract) frac = frac > 0 ? Math.sqrt(frac) : 0;
    return p.lrv + frac * (p.urv - p.lrv);
  }

  /* ------------------------------------------------------------------ validation / normalisation */
  function sanitizeStr(s) { return String(s).replace(/[<>&"'`]/g, "").slice(0, 24); }
  function normalize(raw) {
    if (!raw || typeof raw !== "object") throw err("The file does not contain a circuit object.");
    if (raw.format !== FORMAT) throw err("Not an instrument-loop circuit file (missing format \"" + FORMAT + "\").");
    if (raw.version !== VERSION) throw err("Unsupported circuit file version " + raw.version + ".");
    if (!Array.isArray(raw.components) || !Array.isArray(raw.wires)) throw err("The circuit must contain component and wire lists.");
    if (raw.components.length > LIMITS.components) throw err("Too many components (max " + LIMITS.components + ").");
    if (raw.wires.length > LIMITS.wires) throw err("Too many wires (max " + LIMITS.wires + ").");
    var ids = {}, comps = [], wires = [], seen = {};
    raw.components.forEach(function (c, i) {
      if (!c || typeof c !== "object") throw err("Component " + (i + 1) + " is not an object.");
      var T = TYPES[c.type];
      if (!T) throw err("Unknown component type \"" + sanitizeStr(c.type) + "\".");
      if (typeof c.id !== "string" || !/^[A-Za-z0-9_-]{1,24}$/.test(c.id)) throw err("Invalid component id at position " + (i + 1) + ".");
      if (ids[c.id]) throw err("Duplicate component id \"" + c.id + "\".");
      var x = +c.x, y = +c.y;
      if (!isFinite(x) || !isFinite(y) || x < 0 || y < 0 || x > CANVAS.w || y > CANVAS.h) throw err("Component \"" + c.id + "\" has an invalid position.");
      var params = {}, src = c.params && typeof c.params === "object" ? c.params : {};
      Object.keys(src).forEach(function (k) { if (!T.params[k]) throw err("Unknown parameter \"" + sanitizeStr(k) + "\" on " + c.id + "."); });
      Object.keys(T.params).forEach(function (k) {
        var s = T.params[k], v = src[k];
        if (v === undefined) { params[k] = s.def; return; }
        if (s.t === "num") {
          if (typeof v !== "number" || !isFinite(v) || v < s.min || v > s.max) throw err("Parameter " + k + " of " + c.id + " must be a number between " + s.min + " and " + s.max + ".");
          params[k] = v;
        } else if (s.t === "str") {
          if (typeof v !== "string") throw err("Parameter " + k + " of " + c.id + " must be text.");
          params[k] = sanitizeStr(v);
        } else if (s.t === "enum") {
          if (s.values.indexOf(v) < 0) throw err("Parameter " + k + " of " + c.id + " must be one of " + s.values.join(", ") + ".");
          params[k] = v;
        } else {
          if (typeof v !== "boolean") throw err("Parameter " + k + " of " + c.id + " must be true or false.");
          params[k] = v;
        }
      });
      if (c.type === "tx" && params.lrv === params.urv) throw err("Transmitter " + c.id + " has a zero span (LRV = URV).");
      if (c.type === "ai" && params.lrv === params.urv) throw err("Analog input " + c.id + " has a zero span (LRV = URV).");
      if (c.type === "tx" && params.vmax <= params.vmin) throw err("Transmitter " + c.id + ": maximum voltage must exceed minimum voltage.");
      ids[c.id] = T;
      comps.push({ id: c.id, type: c.type, x: x, y: y, params: params });
    });
    raw.wires.forEach(function (w, i) {
      if (!w || !w.from || !w.to) throw err("Wire " + (i + 1) + " is incomplete.");
      [w.from, w.to].forEach(function (e) {
        if (typeof e.c !== "string" || !ids[e.c]) throw err("Wire " + (i + 1) + " refers to a missing component.");
        if (ids[e.c].terminals.indexOf(e.t) < 0) throw err("Wire " + (i + 1) + " refers to an invalid terminal.");
      });
      if (w.from.c === w.to.c && w.from.t === w.to.t) throw err("Wire " + (i + 1) + " connects a terminal to itself.");
      var a = w.from.c + ":" + w.from.t, b = w.to.c + ":" + w.to.t, key = a < b ? a + "|" + b : b + "|" + a;
      if (seen[key]) return;                                   // drop exact duplicates
      seen[key] = true;
      wires.push({ id: typeof w.id === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(w.id) ? w.id : "w" + (i + 1),
                   from: { c: w.from.c, t: w.from.t }, to: { c: w.to.c, t: w.to.t } });
    });
    return { format: FORMAT, version: VERSION, title: typeof raw.title === "string" ? sanitizeStr(raw.title) : "", components: comps, wires: wires };
  }
  function parse(text) {
    if (typeof text !== "string") throw err("No file content.");
    if (text.length > LIMITS.bytes) throw err("File too large (max " + LIMITS.bytes / 1000 + " kB).");
    var obj;
    try { obj = JSON.parse(text); } catch (e) { throw err("The file is not valid JSON."); }
    return normalize(obj);
  }
  function serialize(circuit) {
    var c = normalize(circuit);
    return JSON.stringify(c, null, 2);
  }

  /* ------------------------------------------------------------------ solver */
  function solve(input) {
    var circuit = normalize(input);
    var comps = circuit.components, byId = {};
    comps.forEach(function (c) { byId[c.id] = c; });
    var msgs = [];
    function msg(level, code, text, ids) { msgs.push({ level: level, code: code, text: text, ids: ids || [] }); }
    function name(c) { return c.params.tag || c.id; }

    // nets via union-find over terminals
    var parent = {};
    function key(c, t) { return c + ":" + t; }
    function find(k) { while (parent[k] !== k) { parent[k] = parent[parent[k]]; k = parent[k]; } return k; }
    comps.forEach(function (c) { TYPES[c.type].terminals.forEach(function (t) { parent[key(c.id, t)] = key(c.id, t); }); });
    circuit.wires.forEach(function (w) { var a = find(key(w.from.c, w.from.t)), b = find(key(w.to.c, w.to.t)); if (a !== b) parent[a] = b; });
    var wired = {};
    circuit.wires.forEach(function (w) { wired[key(w.from.c, w.from.t)] = true; wired[key(w.to.c, w.to.t)] = true; });
    function net(c, t) { return find(key(c, t)); }

    // active two-terminal elements (voltmeters and ground excluded)
    var active = comps.filter(function (c) { return c.type !== "gnd" && !(c.type === "meter" && c.params.mode === "V"); });
    var degree = {}, members = {};
    active.forEach(function (c) {
      ["p", "n"].forEach(function (t) { var n = net(c.id, t); degree[n] = (degree[n] || 0) + 1; (members[n] = members[n] || []).push({ c: c, t: t }); });
    });

    var result = { status: "ok", I: 0, nets: {}, terminalV: {}, elements: {}, readings: {}, loop: [], messages: msgs };
    var psus = comps.filter(function (c) { return c.type === "psu"; });
    var txs = comps.filter(function (c) { return c.type === "tx"; });

    function finish() {
      var worst = msgs.some(function (m) { return m.level === "error"; }) ? "error" : msgs.some(function (m) { return m.level === "warning"; }) ? "warning" : "ok";
      result.status = worst;
      Object.keys(result.nets).forEach(function (n) {
        comps.forEach(function (c) { TYPES[c.type].terminals.forEach(function (t) { if (net(c.id, t) === n) result.terminalV[key(c.id, t)] = result.nets[n]; }); });
      });
      // voltmeter readings (ideal)
      comps.forEach(function (c) {
        if (c.type !== "meter" || c.params.mode !== "V") return;
        var a = result.nets[net(c.id, "p")], b = result.nets[net(c.id, "n")];
        var connected = wired[key(c.id, "p")] && wired[key(c.id, "n")];
        result.readings[c.id] = { kind: "V", value: connected && a !== undefined && b !== undefined ? a - b : null };
      });
      return result;
    }

    if (psus.length === 0) { msg("error", "NO_SUPPLY", "No power supply: a 4–20 mA loop needs a DC source (an external supply or an active/powered AI channel)."); return finish(); }
    if (psus.length > 1) { msg("error", "MULTI_SUPPLY", "More than one supply: this simulator handles a single supply per loop.", psus.map(function (c) { return c.id; })); return finish(); }
    var psu = psus[0], V = psu.params.V;
    if (net(psu.id, "p") === net(psu.id, "n")) { msg("error", "SUPPLY_SHORTED", "The supply terminals are connected directly together (short circuit).", [psu.id]); return finish(); }

    // shorted elements (both terminals on one net)
    active.forEach(function (c) { if (c !== psu && net(c.id, "p") === net(c.id, "n")) msg("warning", "ELEMENT_SHORTED", name(c) + " has both terminals on the same node; it is bypassed.", [c.id]); });

    // branch detection (any net with three or more active terminals)
    var branch = Object.keys(degree).filter(function (n) { return degree[n] >= 3; });
    if (branch.length) {
      var ammeterParallel = branch.some(function (n) { return members[n].some(function (m) { return m.c.type === "meter"; }); });
      if (ammeterParallel) msg("error", "AMMETER_PARALLEL", "A multimeter in current (A) mode is connected in parallel. An ammeter must be placed in series; in parallel it would short the element.", []);
      msg("error", "BRANCH", "The circuit has a branch (a node joining three or more elements). Only a single series loop is supported; parallel paths are not solved.", []);
      return finish();
    }

    // walk the series path from PSU+ around the loop
    var path = [], cur = net(psu.id, "p"), prev = psu, visited = {}, closed = false;
    visited[psu.id] = true;
    for (var guard = 0; guard < 200; guard++) {
      var nextM = (members[cur] || []).filter(function (m) { return m.c !== prev; })[0];
      if (!nextM) {
        var dangling = (members[cur] || []).filter(function (m) { return m.c === prev; })[0];
        msg("error", "OPEN_CIRCUIT", "Open circuit: the current path ends at " + (dangling ? name(dangling.c) + " terminal " + (dangling.t === "p" ? "+" : "−") : "a terminal") + ", which is not connected to anything further.", dangling ? [dangling.c.id] : []);
        break;
      }
      if (nextM.c === psu) {
        if (nextM.t === "n") closed = true;
        break;
      }
      if (visited[nextM.c.id]) break;
      visited[nextM.c.id] = true;
      path.push({ c: nextM.c, entry: nextM.t });
      prev = nextM.c;
      cur = net(nextM.c.id, nextM.t === "p" ? "n" : "p");
    }
    result.loop = path.map(function (s) { return s.c.id; });

    active.forEach(function (c) { if (c !== psu && !visited[c.id]) msg("warning", "NOT_IN_LOOP", name(c) + " is not part of the supply’s current path.", [c.id]); });
    comps.forEach(function (c) {
      if (c.type === "meter" && c.params.mode === "V" && !(wired[key(c.id, "p")] && wired[key(c.id, "n")])) msg("info", "METER_OPEN", name(c) + " (voltmeter) is not fully connected.", [c.id]);
    });

    // known potentials (reference = PSU − unless a ground symbol is attached to a loop node)
    var pot = {};
    function setPot(n, v) { if (pot[n] === undefined) pot[n] = v; }

    var loopTx = path.filter(function (s) { return s.c.type === "tx"; });
    if (loopTx.length > 1) { msg("error", "MULTI_TX", "Two transmitters in one loop: each two-wire transmitter needs its own loop.", loopTx.map(function (s) { return s.c.id; })); }

    if (!closed) {
      // open circuit: no current; propagate supply potentials through passive elements (zero drop at 0 A)
      setPot(net(psu.id, "p"), V); setPot(net(psu.id, "n"), 0);
      [["p", 1], ["n", -1]].forEach(function (start) {
        var at = net(psu.id, start[0]), from = psu, v = start[0] === "p" ? V : 0;
        for (var g = 0; g < 200; g++) {
          var m = (members[at] || []).filter(function (x) { return x.c !== from; })[0];
          if (!m || m.c === psu || m.c.type === "tx" || m.c.type === "iso") break;
          var other = net(m.c.id, m.t === "p" ? "n" : "p");
          setPot(other, v); at = other; from = m.c;
        }
      });
      applyRef(); result.nets = pot; result.I = 0;
      return finish();
    }

    // polarity checks: current must enter the + terminal of polarised elements
    var blocked = false, blockId = null;
    path.forEach(function (s) {
      if (s.entry === "p" || !TYPES[s.c.type].polar) return;
      if ((s.c.type === "tx" || s.c.type === "iso") && !blockId) blockId = s.c.id;
      if (s.c.type === "tx") { blocked = true; msg("error", "REVERSED_TX", "Transmitter " + name(s.c) + " is connected with reversed polarity. Two-wire transmitters normally have reverse-polarity protection, so no loop current flows.", [s.c.id]); }
      else if (s.c.type === "iso") { blocked = true; msg("error", "REVERSED_ISO", name(s.c) + " (" + s.c.params.kind + ") is connected the wrong way round; polarised barriers and isolators do not pass current in reverse.", [s.c.id]); }
      else if (s.c.type === "ai") { msg("error", "REVERSED_AI", "Analog input " + name(s.c) + " is wired with reversed polarity: it would see a negative signal (typically an under-range or channel fault).", [s.c.id]); }
      else if (s.c.type === "meter") { msg("warning", "REVERSED_METER", name(s.c) + " is connected in reverse; it reads a negative current.", [s.c.id]); }
    });

    var Rsum = 0, Vdrops = 0;
    path.forEach(function (s) { Rsum += seriesR(s.c); if (s.c.type === "iso") Vdrops += s.c.params.Vdrop; });
    result.Rtotal = Rsum; result.Vdrops = Vdrops;

    if (loopTx.length > 1 && !blockId) { blocked = true; blockId = loopTx[0].c.id; }
    var I = 0, tx = loopTx.length === 1 ? loopTx[0].c : null, txV = null;
    if (blocked) {
      I = 0;
    } else if (tx) {
      var p = tx.params, cmd = txCommand(p), avail = V - Vdrops - p.vmin;
      var Ilimit = Rsum > 0 ? avail / Rsum * 1000 : (avail >= 0 ? Infinity : 0);   // mA
      result.Icommand = cmd.I; result.IlimitMA = Ilimit;
      if (cmd.alarm) msg("warning", "TX_ALARM", name(tx) + " is signalling a detected fault with its " + cmd.alarm + " alarm current (" + cmd.I + " mA). The AI value is not a process measurement.", [tx.id]);
      if (cmd.saturated) msg("warning", "PV_OUT_OF_RANGE", "The process value is outside the transmitter range; its output saturates at " + cmd.I.toFixed(2) + " mA.", [tx.id]);
      if (avail <= 0) {
        I = 0;
        msg("error", "NO_START", "Transmitter " + name(tx) + " cannot operate: after the barrier/isolator drops only " + (V - Vdrops).toFixed(2) + " V are available, below its minimum of " + p.vmin + " V.", [tx.id]);
      } else if (cmd.I <= Ilimit + 1e-12) {
        I = cmd.I;
        if (Ilimit < p.satHigh) msg("warning", "FULLSCALE_LIMIT", "The loop can only supply " + Ilimit.toFixed(2) + " mA while keeping " + p.vmin + " V at the transmitter; currents above that (high readings, the " + p.satHigh + " mA saturation and upscale alarms) will be distorted.", [tx.id]);
      } else {
        I = Math.max(0, Ilimit);
        msg("error", "UNDERVOLTAGE", "Insufficient voltage at " + name(tx) + ": to drive " + cmd.I.toFixed(2) + " mA it needs " + (p.vmin + cmd.I / 1000 * Rsum + Vdrops).toFixed(2) + " V of supply, but only " + V + " V is available. In this model the current is limited to about " + I.toFixed(2) + " mA and the reading is wrong.", [tx.id]);
      }
      txV = V - Vdrops - I / 1000 * Rsum;
      if (txV > p.vmax) msg("error", "OVERVOLTAGE", "Transmitter terminal voltage " + txV.toFixed(2) + " V exceeds its maximum of " + p.vmax + " V.", [tx.id]);
      if (p.hart) {
        if (Rsum < 230) msg("warning", "HART_LOAD_LOW", "HART is enabled but the loop resistance is " + Rsum.toFixed(0) + " Ω. HART communication typically needs at least 230–250 Ω (check the device documentation).", [tx.id]);
        else msg("info", "HART_LOAD_OK", "Loop resistance " + Rsum.toFixed(0) + " Ω is above the commonly cited HART minimum of 230–250 Ω. HART signalling itself is not simulated.", [tx.id]);
      }
    } else {
      if (Rsum <= 1e-9) { msg("error", "SHORT", "Short circuit: the supply is connected through a near-zero resistance with no current-limiting element.", [psu.id]); I = Infinity; }
      else {
        I = Math.max(0, (V - Vdrops) / Rsum * 1000);
        msg("info", "NO_TRANSMITTER", "No transmitter in the loop: the current is set by the resistance only (I = V / R).");
        if (I > 50) msg("warning", "HIGH_CURRENT", "Loop current " + I.toFixed(1) + " mA is far above 4–20 mA levels; check for a missing transmitter or a short.", [psu.id]);
      }
    }
    result.I = I;
    if (!isFinite(I)) { setPot(net(psu.id, "p"), V); setPot(net(psu.id, "n"), 0); applyRef(); result.nets = pot; return finish(); }

    // element drops and node potentials around the loop, starting from PSU+ at V
    var A = I / 1000, v = V;
    setPot(net(psu.id, "p"), V);
    path.forEach(function (s) {
      var c = s.c, drop;
      if (blocked) drop = c.id === blockId ? v : 0;             // no current: the blocking element takes the full supply
      else if (c.type === "tx") drop = txV;
      else if (c.type === "iso") drop = A > 0 ? c.params.Vdrop + A * c.params.R : 0;
      else drop = A * seriesR(c);
      var sign = s.entry === "p" ? 1 : -1;
      result.elements[c.id] = { drop: drop, P: blocked ? 0 : A * A * seriesR(c) + (c.type === "iso" && A > 0 ? A * c.params.Vdrop : 0), current: sign * I };
      v = v - drop;
      setPot(net(c.id, s.entry === "p" ? "n" : "p"), v);
    });
    setPot(net(psu.id, "n"), 0);
    applyRef();
    result.nets = pot;
    if (tx && txV !== null && !blocked) { result.txVoltage = txV; result.txMargin = txV - tx.params.vmin; }

    // readings and checks
    path.forEach(function (s) {
      var c = s.c, sign = s.entry === "p" ? 1 : -1;
      if (c.type === "ai") {
        var Iai = sign * I, pv = aiValue(c.params, Iai);
        var dg = root.InstCalc ? root.InstCalc.diagnose(Math.max(0, Iai)) : null;
        result.readings[c.id] = { kind: "AI", mA: Iai, V: Iai / 1000 * c.params.R, pv: pv, unit: c.params.unit, diagnosis: dg };
        if (tx && (tx.params.lrv !== c.params.lrv || tx.params.urv !== c.params.urv || tx.params.unit !== c.params.unit))
          msg("warning", "RANGE_MISMATCH", "Range mismatch: " + name(tx) + " is ranged " + tx.params.lrv + "–" + tx.params.urv + " " + tx.params.unit + " but " + name(c) + " is configured " + c.params.lrv + "–" + c.params.urv + " " + c.params.unit + ". The displayed value will be wrong.", [tx.id, c.id]);
        if (tx && tx.params.output === "dp" && !c.params.extract)
          msg("warning", "EXTRACTION_MISSING", name(tx) + " sends differential pressure (no square-root extraction) but " + name(c) + " scales it linearly, so the flow reads low: it shows % DP, not % flow.", [tx.id, c.id]);
        if (tx && tx.params.output !== "dp" && c.params.extract)
          msg("warning", "EXTRACTION_DOUBLE", name(c) + " applies square-root extraction to a signal that is already linear in the process value; extraction must be applied only once.", [tx.id, c.id]);
      }
      if (c.type === "meter" && c.params.mode === "A") result.readings[c.id] = { kind: "A", value: sign * I };
      if (c.type === "res") {
        var P = (I / 1000) * (I / 1000) * c.params.R;
        if (P > c.params.W) msg("error", "RES_OVERLOAD", name(c) + " dissipates " + (P * 1000).toFixed(1) + " mW, above its " + c.params.W + " W rating.", [c.id]);
        else if (P > 0.5 * c.params.W) msg("warning", "RES_DERATE", name(c) + " dissipates " + (P * 1000).toFixed(1) + " mW, more than half its " + c.params.W + " W rating.", [c.id]);
      }
      if (c.type === "iso" && c.params.kind === "barrier") msg("info", "IS_NOTE", name(c) + " is an educational series model only. Intrinsic-safety design requires entity-parameter checks (Uo, Io, Po, Co, Lo) against certified documentation.", [c.id]);
    });
    if (tx && tx.params.kind === "T" && /°C/.test(tx.params.unit) && tx.params.pv >= -200 && tx.params.pv <= 850 && root.InstCalc)
      result.readings[tx.id] = { kind: "RTD", R: root.InstCalc.rtdResistance(tx.params.pv, 100), note: "Pt100 sensor resistance at the process temperature (IEC 60751)" };
    if (msgs.every(function (m) { return m.level !== "error" && m.level !== "warning"; }) && tx)
      msg("ok", "LOOP_OK", "The loop is complete, polarity is correct and the transmitter has " + result.txMargin.toFixed(2) + " V above its minimum operating voltage.", []);
    return finish();

    function applyRef() {
      var gnds = comps.filter(function (c) { return c.type === "gnd" && wired[key(c.id, "g")]; });
      var refNets = {};
      gnds.forEach(function (g) { refNets[net(g.id, "g")] = true; });
      var list = Object.keys(refNets).filter(function (n) { return pot[n] !== undefined || degree[n]; });
      if (list.length > 1) msg("warning", "GROUND_LOOP", "Ground is connected at more than one point in the loop. In a real installation this creates a ground loop or a short across part of the loop; only one reference point is used here.", gnds.map(function (g) { return g.id; }));
      var ref = list.filter(function (n) { return pot[n] !== undefined; })[0];
      var shift = ref !== undefined ? pot[ref] : 0;
      if (shift) Object.keys(pot).forEach(function (n) { pot[n] -= shift; });
      result.reference = ref !== undefined ? "ground symbol" : "supply negative terminal";
    }
  }

  /* ------------------------------------------------------------------ examples */
  // parameters are deep-copied so that edits to one example instance never alter the shared defaults
  function C(id, type, x, y, params) { return { id: id, type: type, x: x, y: y, params: JSON.parse(JSON.stringify(params || {})) }; }
  function W(a, at, b, bt) { return { from: { c: a, t: at }, to: { c: b, t: bt } }; }
  var BASE_TX = { tag: "PIT-101", kind: "P", lrv: 0, urv: 10, unit: "bar", pv: 5, vmin: 10.5, vmax: 42 };
  var BASE_AI = { tag: "PLC AI-01", system: "PLC", R: 250, lrv: 0, urv: 10, unit: "bar" };
  function base(title, extraComps, wires) {
    return { format: FORMAT, version: VERSION, title: title,
      components: [C("psu", "psu", 120, 300, { tag: "PSU-1", V: 24 }), C("tx", "tx", 460, 110, BASE_TX), C("ai", "ai", 780, 300, BASE_AI)].concat(extraComps || []),
      wires: wires };
  }
  var EXAMPLES = {
    correct: function () {
      return base("Example 1 — correct 2-wire loop", [C("dmm", "meter", 780, 520, { tag: "DMM", mode: "V" }), C("gnd", "gnd", 120, 520)],
        [W("psu", "p", "tx", "p"), W("tx", "n", "ai", "p"), W("ai", "n", "psu", "n"), W("dmm", "p", "ai", "p"), W("dmm", "n", "ai", "n"), W("gnd", "g", "psu", "n")]);
    },
    lowVoltage: function () {
      var c = base("Example 2 — insufficient transmitter voltage",
        [C("bar", "iso", 300, 110, { tag: "IS barrier", kind: "barrier", Vdrop: 0.9, R: 340 }), C("cbl", "cable", 640, 110, { tag: "CBL-1", length: 1500, ohmPerKm: 40 })],
        [W("psu", "p", "bar", "p"), W("bar", "n", "tx", "p"), W("tx", "n", "cbl", "p"), W("cbl", "n", "ai", "p"), W("ai", "n", "psu", "n")]);
      c.components[1].params = Object.assign({}, BASE_TX, { pv: 9, vmin: 12 });
      c.components[1].x = 470; c.components[1].y = 300;
      return c;
    },
    open: function () {
      return base("Example 3 — open circuit", [], [W("psu", "p", "tx", "p"), W("ai", "n", "psu", "n")]);
    },
    polarity: function () {
      return base("Example 4 — reversed transmitter polarity", [], [W("psu", "p", "tx", "n"), W("tx", "p", "ai", "p"), W("ai", "n", "psu", "n")]);
    },
    hart: function () {
      var c = base("Example 5 — HART-compatible loop concept", [C("cbl", "cable", 640, 110, { tag: "CBL-1", length: 500, ohmPerKm: 36.7 })],
        [W("psu", "p", "tx", "p"), W("tx", "n", "cbl", "p"), W("cbl", "n", "ai", "p"), W("ai", "n", "psu", "n")]);
      c.components[1].params = Object.assign({}, BASE_TX, { hart: true, pv: 7.5 });
      c.components[1].x = 380;
      return c;
    }
  };

  /* ------------------------------------------------------------------ transmitter variants (guided mode) */
  var VARIANTS = {
    P: { tx: { tag: "PIT-101", kind: "P", lrv: 0, urv: 10, unit: "bar", pv: 5, vmin: 10.5, output: "linear" }, ai: { tag: "PLC AI-01", lrv: 0, urv: 10, unit: "bar", extract: false } },
    T: { tx: { tag: "TIT-201", kind: "T", lrv: -50, urv: 150, unit: "°C", pv: 60, vmin: 11, output: "linear" }, ai: { tag: "DCS AI-02", system: "DCS", lrv: -50, urv: 150, unit: "°C", extract: false } },
    F: { tx: { tag: "FIT-301", kind: "F", lrv: 0, urv: 250, unit: "m³/h", pv: 150, vmin: 10.5, output: "dp" }, ai: { tag: "DCS AI-03", system: "DCS", lrv: 0, urv: 250, unit: "m³/h", extract: true } },
    L: { tx: { tag: "LIT-401", kind: "L", lrv: 0, urv: 5, unit: "m", pv: 2.5, vmin: 10.5, output: "linear" }, ai: { tag: "PLC AI-04", lrv: 0, urv: 5, unit: "m", extract: false } }
  };
  function variant(kind) { var v = VARIANTS[kind] || VARIANTS.P; return { tx: Object.assign({}, BASE_TX, v.tx), ai: Object.assign({}, BASE_AI, v.ai) }; }

  /* ------------------------------------------------------------------ guided exercises
     Each check() normalises and solves the CURRENT circuit and inspects topology, polarity,
     readings and parameters. Nothing is scripted: an incorrect circuit cannot pass. */
  function has(r, code) { return r.messages.some(function (m) { return m.code === code; }); }
  function inLoop(r, id) { return r.loop.indexOf(id) >= 0; }
  function first(c, type) { return c.components.filter(function (x) { return x.type === type; })[0]; }
  function item(ok, text) { return { ok: !!ok, text: text }; }
  function verdict(items, explanation) { return { pass: items.every(function (i) { return i.ok; }), items: items, explanation: explanation }; }
  function mA(r) { return isFinite(r.I) ? r.I.toFixed(2) : "—"; }
  var EXERCISES = [
    { id: "build", title: "Build a correct 2-wire transmitter loop",
      objective: "Wire the supply, the transmitter and the analog input into one series loop so that the transmitter current reaches the AI.",
      steps: ["Connect the supply + terminal to the transmitter + terminal.", "Connect the transmitter − terminal to the AI + terminal.", "Connect the AI − terminal back to the supply − terminal.", "Press Check."],
      instrument: true,
      initial: function (kind) {
        var v = variant(kind);
        return { format: FORMAT, version: VERSION, title: "Exercise 1", wires: [],
          components: [C("psu", "psu", 80, 300, { tag: "PSU-1", V: 24 }), C("tx", "tx", 420, 110, v.tx), C("ai", "ai", 760, 300, v.ai)] };
      },
      check: function (c) {
        c = normalize(c); var r = solve(c), tx = first(c, "tx"), ai = first(c, "ai");
        return verdict([
          item(first(c, "psu") && !has(r, "NO_SUPPLY"), "A 24 VDC supply is present."),
          item(tx && inLoop(r, tx.id), "The transmitter is in the supply’s current path."),
          item(ai && inLoop(r, ai.id), "The analog input is in the same series loop."),
          item(!has(r, "OPEN_CIRCUIT") && !has(r, "BRANCH"), "The loop is closed and has no branches."),
          item(!has(r, "REVERSED_TX") && !has(r, "REVERSED_AI"), "Current enters the transmitter and the AI at their + terminals."),
          item(r.status !== "error" && r.I >= 3.8 && r.I <= 20.5, "A valid 4–20 mA current flows (" + mA(r) + " mA).")
        ], "In a two-wire loop the transmitter draws its power from the loop and regulates the series current. The AI input resistance turns that current into a voltage for the analog-to-digital converter. Current must enter every polarised device at its + terminal.");
      } },
    { id: "voltage", title: "Read the voltage across a 250 Ω AI input",
      objective: "Connect the multimeter (voltmeter mode) across the AI input and enter the voltage you expect it to read.",
      steps: ["Connect the multimeter + to the AI + terminal and the multimeter − to the AI − terminal.", "Calculate V = I × R from the loop current shown in the results.", "Enter your value and press Check."],
      answer: { label: "Expected voltage across the AI", unit: "V" },
      initial: function () {
        var c = EXAMPLES.correct(); c.title = "Exercise 2";
        c.wires = c.wires.filter(function (w) { return w.from.c !== "dmm" && w.to.c !== "dmm"; });
        c.components.forEach(function (x) { if (x.id === "tx") x.params.pv = 7; });
        return c;
      },
      check: function (c, answer) {
        c = normalize(c); var r = solve(c), ai = first(c, "ai"), dmm = first(c, "meter");
        var Vai = ai && r.readings[ai.id] ? r.readings[ai.id].V : NaN, rd = dmm && r.readings[dmm.id] ? r.readings[dmm.id].value : null;
        var across = !!(dmm && dmm.params.mode === "V" && rd !== null && Math.abs(rd - Vai) < 1e-6);
        var a = parseFloat(answer);
        return verdict([
          item(r.status !== "error" && ai && inLoop(r, ai.id), "The loop is complete and the AI carries the loop current."),
          item(dmm && dmm.params.mode === "V", "The multimeter is in voltage (V) mode."),
          item(across, rd === null ? "Connect the multimeter across the AI input." : "The multimeter reads " + rd.toFixed(3) + " V" + (across ? " across the AI input." : ": connect + to AI+ and − to AI−.")),
          item(isFinite(a) && isFinite(Vai) && Math.abs(a - Vai) <= 0.02, isFinite(a) ? "Your value " + a + " V compared with I × R = " + (isFinite(Vai) ? Vai.toFixed(3) : "—") + " V (±0.02 V)." : "Enter the expected voltage.")
        ], "A voltmeter is connected in parallel with the element it measures. With 250 Ω, 4 mA gives 1 V and 20 mA gives 5 V, which is why 1–5 V inputs and 4–20 mA loops carry the same information.");
      } },
    { id: "open", title: "Find and repair an open circuit",
      objective: "The AI reads 0 mA. Find the missing connection and restore the loop.",
      steps: ["Look at the terminal voltages: with no current, the full 24 V appears at every point up to the break.", "Add the missing wire.", "Press Check."],
      initial: function () { var c = EXAMPLES.open(); c.title = "Exercise 3"; return c; },
      check: function (c) {
        c = normalize(c); var r = solve(c), tx = first(c, "tx"), ai = first(c, "ai");
        return verdict([
          item(!has(r, "OPEN_CIRCUIT"), "No open circuit remains."),
          item(tx && ai && inLoop(r, tx.id) && inLoop(r, ai.id), "Transmitter and AI are both in the loop."),
          item(!has(r, "REVERSED_TX") && !has(r, "REVERSED_AI"), "Polarity is correct."),
          item(r.status !== "error" && r.I >= 3.8, "Loop current restored (" + mA(r) + " mA).")
        ], "With an open circuit no current flows, so the passive elements drop no voltage. Measuring the voltage at successive terminals, from the supply towards the field, locates the break.");
      } },
    { id: "lowv", title: "Fix insufficient transmitter voltage",
      objective: "The transmitter cannot reach high currents because the barrier, the long cable and the AI take too much voltage. Make the loop work up to the 20.5 mA saturation current without removing the barrier or shortening the 1500 m cable run.",
      steps: ["Inspect the transmitter terminal voltage and the ‘maximum current at Vmin’.", "Change parameters: e.g. supply voltage, cable conductor resistance (larger conductor), or a transmitter with a lower minimum voltage.", "Press Check."],
      initial: function () { var c = EXAMPLES.lowVoltage(); c.title = "Exercise 4"; return c; },
      check: function (c) {
        c = normalize(c); var r = solve(c), iso = first(c, "iso"), cbl = first(c, "cable"), tx = first(c, "tx");
        return verdict([
          item(iso && inLoop(r, iso.id), "The barrier is still in the loop."),
          item(cbl && inLoop(r, cbl.id) && cbl.params.length >= 1500, "The 1500 m cable run is still in the loop."),
          item(!has(r, "UNDERVOLTAGE") && !has(r, "NO_START") && r.status !== "error", "The transmitter has at least its minimum voltage at the present signal."),
          item(tx && !has(r, "FULLSCALE_LIMIT") && r.IlimitMA >= tx.params.satHigh, "The loop can supply " + (tx ? tx.params.satHigh : 20.5) + " mA (limit " + (isFinite(r.IlimitMA) ? r.IlimitMA.toFixed(2) : "—") + " mA)."),
          item(!has(r, "OVERVOLTAGE"), "The transmitter maximum voltage is not exceeded.")
        ], "The supply must cover the transmitter minimum voltage plus I × (all series resistance) plus fixed drops, at the highest current the device can produce. Remedies include a higher but permitted supply voltage, lower-resistance cable, a lower-burden input or a transmitter with a lower minimum voltage. Never bypass a barrier: in hazardous areas it is part of the certified protection concept.");
      } },
    { id: "range", title: "Trace a range mismatch",
      objective: "The transmitter and the PLC disagree about the process value. Correct the configuration so that the PLC shows the field value.",
      steps: ["Compare the transmitter LRV/URV with the AI LRV/URV.", "The transmitter is calibrated 0–10 bar: correct the wrong side.", "Press Check."],
      initial: function () { var c = EXAMPLES.correct(); c.title = "Exercise 5"; c.components.forEach(function (x) { if (x.id === "ai") x.params.urv = 16; if (x.id === "tx") x.params.pv = 6; }); return c; },
      check: function (c) {
        c = normalize(c); var r = solve(c), tx = first(c, "tx"), ai = first(c, "ai"), rd = ai && r.readings[ai.id];
        return verdict([
          item(r.status !== "error", "The loop works electrically."),
          item(tx && tx.params.lrv === 0 && tx.params.urv === 10, "The transmitter keeps its calibrated 0–10 bar range."),
          item(!has(r, "RANGE_MISMATCH"), "Transmitter and AI ranges and units agree."),
          item(rd && tx && Math.abs(rd.pv - tx.params.pv) < 1e-6, "The PLC value equals the field value (" + (rd ? rd.pv.toFixed(2) : "—") + " vs " + (tx ? tx.params.pv : "—") + " bar).")
        ], "The current is the same in both cases; only the scaling differs. 12 mA is 50 % of span: 5 bar on a 0–10 bar range but 8 bar on 0–16 bar. Always check that the transmitter range, the AI scaling and the engineering units match.");
      } }
  ];

  root.LoopSim = { FORMAT: FORMAT, VERSION: VERSION, CANVAS: CANVAS, LIMITS: LIMITS, TYPES: TYPES, normalize: normalize, parse: parse,
    serialize: serialize, solve: solve, examples: EXAMPLES, cableR: cableR, txCommand: txCommand, aiValue: aiValue,
    variants: VARIANTS, variant: variant, exercises: EXERCISES };

})(typeof window !== "undefined" ? window : this);

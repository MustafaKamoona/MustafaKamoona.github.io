/* Lightweight SVG charts (no dependencies). Each .chart[data-chart] element holds a JSON spec:
   { "type": "bar" | "line" | "stacked" | "donut", "unit": "...", "categories": [...],
     "series": [{ "name": "...", "slot": 1, "values": [...] }], "decimals": 1 }
   or { "source": "pubs-year" | "pubs-theme" } to derive counts from the publication list
   rendered on the same page. Values from publications are shown verbatim. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";

  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function niceStep(v, n) {
    var raw = v / (n || 4), p = Math.pow(10, Math.floor(Math.log10(raw)));
    var steps = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) if (steps[i] * p >= raw) return steps[i] * p;
    return 10 * p;
  }
  function fmt(v, d) { return v.toLocaleString("en-US", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function escHtml(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  function colPath(x, y, w, h, roundTop) {
    var r = roundTop ? Math.min(4, w / 2, h) : 0;
    return "M" + x + "," + (y + h) + "V" + (y + r) + (r ? "Q" + x + "," + y + " " + (x + r) + "," + y : "") +
      "H" + (x + w - r) + (r ? "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) : "") + "V" + (y + h) + "Z";
  }

  /* --- derive specs from the publication list (single source of truth) --- */
  var TYPE_SERIES = [["journal", "Journal articles", 1], ["conference", "Conference papers", 2], ["chapter", "Book chapters", 3]];
  var THEME_SERIES = [["acdc", "Hybrid AC/DC grids & microgrids", 1], ["ev", "Electric vehicles", 2], ["pv", "Photovoltaic systems", 3],
                      ["other", "Other engineering applications", 4]];
  function fromPubs(source) {
    var pubs = Array.prototype.map.call(document.querySelectorAll(".pub[data-type]"), function (p) {
      return { type: p.getAttribute("data-type"), year: +p.getAttribute("data-pubyear"), theme: p.getAttribute("data-theme") };
    });
    if (source === "pubs-year") {
      var years = pubs.map(function (p) { return p.year; });
      var y0 = Math.min.apply(null, years), y1 = Math.max.apply(null, years), cats = [];
      for (var y = y0; y <= y1; y++) cats.push(String(y));
      return { type: "stacked", unit: "publications", categories: cats, decimals: 0,
        series: TYPE_SERIES.map(function (t) {
          return { name: t[1], slot: t[2], values: cats.map(function (c) {
            return pubs.filter(function (p) { return p.type === t[0] && String(p.year) === c; }).length; }) };
        }).filter(function (s) { return s.values.some(Boolean); }) };
    }
    return { type: "donut", unit: "publications", center: "publications",
      segments: THEME_SERIES.map(function (t) {
        return { name: t[1], slot: t[2], value: pubs.filter(function (p) { return p.theme === t[0]; }).length };
      }).filter(function (s) { return s.value > 0; }) };
  }

  function tooltip(box) {
    var tip = box.querySelector(".chart-tip");
    if (!tip) { tip = document.createElement("div"); tip.className = "chart-tip"; box.appendChild(tip); }
    return tip;
  }
  function placeTip(tip, svg, W, x, y) {
    var sx = svg.getBoundingClientRect().width / W;
    tip.style.left = (x * sx) + "px"; tip.style.top = (y * sx) + "px"; tip.classList.add("show");
  }
  function axesY(ax, iw, ih, min, max, step, d) {
    var n = Math.round((max - min) / step);
    for (var i = 0; i <= n; i++) {
      var v = min + i * step, y = ih - (v - min) / (max - min) * ih;
      if (i > 0) el("line", { "class": "gridline", x1: 0, x2: iw, y1: y, y2: y }, ax);
      el("text", { x: -10, y: y + 4, "text-anchor": "end" }, ax).textContent = fmt(v, d);
    }
  }
  function bindHover(hit, show, hide) {
    hit.addEventListener("mouseenter", show); hit.addEventListener("mouseleave", hide);
    hit.addEventListener("focus", show); hit.addEventListener("blur", hide);
  }

  /* ---------------- grouped / stacked columns ---------------- */
  function renderColumns(box, spec, W) {
    var H = 270, m = { t: 30, r: 8, b: 34, l: 48 }, iw = W - m.l - m.r, ih = H - m.t - m.b, d = spec.decimals || 0;
    var stacked = spec.type === "stacked", n = spec.categories.length, k = spec.series.length, tops = [];
    for (var c = 0; c < n; c++) {
      var sum = 0, mx = 0;
      spec.series.forEach(function (s) { sum += s.values[c]; mx = Math.max(mx, s.values[c]); });
      tops.push(stacked ? sum : mx);
    }
    var top = Math.max.apply(null, tops) * 1.08 || 1, step = niceStep(top);
    if (stacked) step = Math.max(1, Math.round(step));
    var max = step * Math.ceil(top / step);
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": box.getAttribute("data-label") || "" });
    var g = el("g", { transform: "translate(" + m.l + "," + m.t + ")" }, svg), ax = el("g", { "class": "axis" }, g);
    axesY(ax, iw, ih, 0, max, step, step < 1 ? Math.min(3, Math.ceil(-Math.log10(step) - 1e-9)) : 0);
    el("text", { x: -m.l + 2, y: -18, "class": "lbl" }, ax).textContent = spec.unit;
    var band = iw / n, gap = 2, bw = stacked ? Math.min(28, band * 0.5) : Math.min(24, (band * 0.62) / k);
    var groupW = stacked ? bw : k * bw + (k - 1) * gap;
    var labelW = (String(fmt(max, d)).length + 1) * 6.6, labelAll = bw + gap >= labelW;
    var tip = tooltip(box);
    spec.categories.forEach(function (cat, ci) {
      var gx = band * ci + (band - groupW) / 2, bars = [], acc = 0, lastIdx = -1;
      el("text", { x: band * ci + band / 2, y: ih + 22, "text-anchor": "middle" }, ax).textContent = cat;
      spec.series.forEach(function (s, si) { if (s.values[ci] > 0) lastIdx = si; });
      spec.series.forEach(function (s, si) {
        var v = s.values[ci], h = ih * v / max;
        if (stacked) {
          if (v <= 0) return;
          var yTop = ih - ih * acc / max - h, isTop = si === lastIdx, trim = isTop ? 0 : gap;
          bars.push(el("path", { "class": "bar", d: colPath(gx, yTop + trim, bw, Math.max(0, h - trim), isTop), fill: "var(--series-" + s.slot + ")" }, g));
          acc += v;
        } else {
          var x = gx + si * (bw + gap);
          bars.push(el("path", { "class": "bar", d: colPath(x, ih - h, bw, h, true), fill: "var(--series-" + s.slot + ")" }, g));
          if (labelAll || si === 0) el("text", { "class": "val", x: x + bw / 2, y: ih - h - 6, "text-anchor": "middle" }, g).textContent = fmt(v, d);
        }
      });
      if (stacked && acc > 0) el("text", { "class": "val", x: gx + bw / 2, y: ih - ih * acc / max - 6, "text-anchor": "middle" }, g).textContent = fmt(acc, 0);
      var hit = el("rect", { "class": "hit", x: band * ci, y: 0, width: band, height: ih + 26, tabindex: 0,
        "aria-label": cat + ": " + spec.series.map(function (s) { return s.name + " " + fmt(s.values[ci], d); }).join(", ") }, g);
      bindHover(hit, function () {
        box.classList.add("hovering"); bars.forEach(function (b) { b.classList.add("on"); });
        tip.innerHTML = "<b>" + escHtml(cat) + "</b><br>" + spec.series.filter(function (s) { return !stacked || s.values[ci] > 0; }).map(function (s) {
          return escHtml(s.name) + ": <b>" + fmt(s.values[ci], d) + "</b> " + (stacked ? "" : spec.unit); }).join("<br>") +
          (stacked ? "<br>Total: <b>" + fmt(acc, 0) + "</b>" : "");
        placeTip(tip, svg, W, m.l + band * ci + band / 2, m.t + 8);
      }, function () { box.classList.remove("hovering"); bars.forEach(function (b) { b.classList.remove("on"); }); tip.classList.remove("show"); });
    });
    el("line", { "class": "baseline", x1: 0, x2: iw, y1: ih, y2: ih }, g);
    return svg;
  }

  /* ---------------- line ---------------- */
  function renderLine(box, spec, W) {
    var H = 280, m = { t: 30, r: 14, b: 44, l: 58 }, iw = W - m.l - m.r, ih = H - m.t - m.b, d = spec.decimals || 0;
    var all = [];
    spec.series.forEach(function (s) { all = all.concat(s.values); });
    (spec.refLines || []).forEach(function (r) { all.push(r.value); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.1 || 1;
    var step = niceStep(hi - lo + 2 * pad, 4), min = Math.floor((lo - pad) / step) * step, max = Math.ceil((hi + pad) / step) * step;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": box.getAttribute("data-label") || "" });
    var g = el("g", { transform: "translate(" + m.l + "," + m.t + ")" }, svg), ax = el("g", { "class": "axis" }, g);
    axesY(ax, iw, ih, min, max, step, spec.axisDecimals !== undefined ? spec.axisDecimals : d);
    el("text", { x: -m.l + 2, y: -18, "class": "lbl" }, ax).textContent = spec.unit;
    var n = spec.categories.length, X = function (i) { return n === 1 ? iw / 2 : 8 + i / (n - 1) * (iw - 16); };
    var Y = function (v) { return ih - (v - min) / (max - min) * ih; };
    spec.categories.forEach(function (c, i) { el("text", { x: X(i), y: ih + 20, "text-anchor": "middle" }, ax).textContent = c; });
    if (spec.xLabel) el("text", { x: iw / 2, y: ih + 38, "text-anchor": "middle", "class": "lbl" }, ax).textContent = spec.xLabel;
    el("line", { "class": "baseline", x1: 0, x2: iw, y1: ih, y2: ih }, g);
    (spec.refLines || []).forEach(function (r) {
      var yy = Y(r.value);
      el("line", { "class": "refline", x1: 0, x2: iw, y1: yy, y2: yy, stroke: "var(--series-" + r.slot + ")" }, g);
      el("text", { "class": "reflabel", x: iw - 2, y: yy - 6, "text-anchor": "end" }, g).textContent = r.label;
    });
    var dots = [];
    spec.series.forEach(function (s) {
      el("path", { "class": "line", d: s.values.map(function (v, i) { return (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); }).join(""),
                   stroke: "var(--series-" + s.slot + ")" }, g);
      dots.push(s.values.map(function (v, i) { return el("circle", { "class": "dot", cx: X(i), cy: Y(v), r: 4, fill: "var(--series-" + s.slot + ")" }, g); }));
    });
    var cross = el("line", { "class": "crosshair", x1: 0, x2: 0, y1: 0, y2: ih, opacity: 0 }, g), tip = tooltip(box);
    var w = n === 1 ? iw : (iw - 16) / (n - 1);
    spec.categories.forEach(function (c, i) {
      var hit = el("rect", { "class": "hit", x: X(i) - w / 2, y: 0, width: w, height: ih, tabindex: 0,
        "aria-label": (spec.xLabel || "") + " " + c + ": " + spec.series.map(function (s) { return s.name + " " + fmt(s.values[i], d) + " " + spec.unit; }).join(", ") }, g);
      bindHover(hit, function () {
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("opacity", 1);
        dots.forEach(function (ds) { ds[i].setAttribute("r", 6); });
        tip.innerHTML = "<b>" + escHtml((spec.xLabel ? spec.xLabel + " " : "") + c) + "</b><br>" + spec.series.map(function (s) {
          return escHtml(s.name) + ": <b>" + fmt(s.values[i], d) + "</b> " + spec.unit; }).join("<br>");
        placeTip(tip, svg, W, m.l + X(i), m.t + 8);
      }, function () { cross.setAttribute("opacity", 0); dots.forEach(function (ds) { ds[i].setAttribute("r", 4); }); tip.classList.remove("show"); });
    });
    return svg;
  }

  /* ---------------- donut ---------------- */
  function renderDonut(box, spec, W) {
    var size = Math.min(W, 280), cx = size / 2, cy = size / 2, R = size / 2 - 6, r = R * 0.6;
    var total = spec.segments.reduce(function (a, s) { return a + s.value; }, 0);
    var svg = el("svg", { viewBox: "0 0 " + size + " " + size, role: "img", "aria-label": box.getAttribute("data-label") || "", "class": "donut" });
    var a0 = -Math.PI / 2, tip = tooltip(box), gapA = spec.segments.length > 1 ? 2 / R : 0;
    var P = function (rad, ang) { return (cx + rad * Math.cos(ang)).toFixed(2) + "," + (cy + rad * Math.sin(ang)).toFixed(2); };
    spec.segments.forEach(function (s) {
      var a1 = a0 + s.value / total * Math.PI * 2, s0 = a0 + gapA / 2, s1 = a1 - gapA / 2, large = s1 - s0 > Math.PI ? 1 : 0, mid = (a0 + a1) / 2;
      var path = spec.segments.length === 1 ?
        "M" + P(R, -Math.PI / 2) + "A" + R + "," + R + " 0 1 1 " + P(R, Math.PI * 1.5 - 1e-4) + "L" + P(r, Math.PI * 1.5 - 1e-4) +
        "A" + r + "," + r + " 0 1 0 " + P(r, -Math.PI / 2) + "Z" :
        "M" + P(R, s0) + "A" + R + "," + R + " 0 " + large + " 1 " + P(R, s1) + "L" + P(r, s1) + "A" + r + "," + r + " 0 " + large + " 0 " + P(r, s0) + "Z";
      var seg = el("path", { d: path, fill: "var(--series-" + s.slot + ")", "class": "seg", tabindex: 0, "aria-label": s.name + ": " + s.value + " of " + total }, svg);
      bindHover(seg, function () {
        seg.classList.add("on");
        tip.innerHTML = "<b>" + escHtml(s.name) + "</b><br>" + s.value + " of " + total + " (" + fmt(s.value / total * 100, 0) + " %)";
        placeTip(tip, svg, size, cx + (R + r) / 2 * Math.cos(mid), cy + (R + r) / 2 * Math.sin(mid));
      }, function () { seg.classList.remove("on"); tip.classList.remove("show"); });
      a0 = a1;
    });
    el("text", { x: cx, y: cy + 4, "text-anchor": "middle", "class": "donut-total" }, svg).textContent = total;
    el("text", { x: cx, y: cy + 24, "text-anchor": "middle", "class": "donut-sub" }, svg).textContent = spec.center || "";
    return svg;
  }

  function fillLegendAndTable(box, spec) {
    var card = box.closest(".chart-card"), lg = card && card.querySelector(".legend[data-auto]");
    var total = spec.segments ? spec.segments.reduce(function (a, x) { return a + x.value; }, 0) : 0;
    if (lg) lg.innerHTML = (spec.segments || spec.series).map(function (s) {
      return '<span><i style="background:var(--series-' + s.slot + ')"></i>' + escHtml(s.name) +
        (spec.segments ? " · " + s.value + " (" + fmt(s.value / total * 100, 0) + " %)" : "") + "</span>";
    }).join("");
    var table = card && card.querySelector("table[data-auto]");
    if (!table) return;
    if (spec.segments) {
      table.innerHTML = '<thead><tr><th>Theme</th><th class="num">Publications</th></tr></thead><tbody>' +
        spec.segments.map(function (s) { return "<tr><td>" + escHtml(s.name) + '</td><td class="num">' + s.value + "</td></tr>"; }).join("") + "</tbody>";
    } else {
      table.innerHTML = "<thead><tr><th>Year</th>" + spec.series.map(function (s) { return '<th class="num">' + escHtml(s.name) + "</th>"; }).join("") +
        "</tr></thead><tbody>" + spec.categories.map(function (c, i) {
          return "<tr><td>" + c + "</td>" + spec.series.map(function (s) { return '<td class="num">' + s.values[i] + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody>";
    }
  }

  function render(box) {
    var spec;
    try { spec = JSON.parse(box.querySelector('script[type="application/json"]').textContent); } catch (e) { return; }
    if (spec.source) { spec = fromPubs(spec.source); fillLegendAndTable(box, spec); }
    var old = box.querySelector("svg"); if (old) old.remove();
    if (!box.clientWidth) return;                        // hidden (e.g. inactive tab): render when shown
    var W = Math.max(280, Math.round(box.clientWidth));
    var type = spec.type || "bar";
    var svg = type === "line" ? renderLine(box, spec, W) : type === "donut" ? renderDonut(box, spec, W) : renderColumns(box, spec, W);
    box.insertBefore(svg, box.querySelector(".chart-tip"));
  }

  var charts = document.querySelectorAll(".chart[data-chart]");
  function renderAll() { Array.prototype.forEach.call(charts, render); }
  renderAll();
  var lastW = window.innerWidth, timer;
  window.addEventListener("resize", function () {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth; clearTimeout(timer); timer = setTimeout(renderAll, 150);
  });
  document.addEventListener("tabchange", function () { setTimeout(renderAll, 0); });
})();

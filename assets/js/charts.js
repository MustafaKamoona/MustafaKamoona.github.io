/* Grouped column charts rendered as inline SVG from JSON embedded in the page.
   Each chart reads <script type="application/json"> inside its .chart element:
   { "unit": "kWh", "categories": [...], "series": [{ "name": "...", "slot": 1, "values": [...] }] }
   Values come verbatim from the cited publication; nothing is computed or rescaled here. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";

  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  // round tick step (1, 2, 2.5 or 5 × 10^n) giving 3–5 intervals
  function niceStep(v) {
    var raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw)));
    var steps = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) if (steps[i] * p >= raw) return steps[i] * p;
    return 10 * p;
  }
  function fmt(v, d) { return v.toLocaleString("en-US", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }

  // column with 4px rounded top, square baseline
  function colPath(x, y, w, h) {
    var r = Math.min(4, w / 2, h);
    return "M" + x + "," + (y + h) + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y +
      "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (y + h) + "Z";
  }

  function render(box) {
    var spec;
    try { spec = JSON.parse(box.querySelector('script[type="application/json"]').textContent); } catch (e) { return; }
    var old = box.querySelector("svg");
    if (old) old.remove();
    var W = Math.max(300, Math.round(box.clientWidth || 560)), H = 270, m = { t: 30, r: 8, b: 34, l: 48 };
    var d = spec.decimals || 0;
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var all = [];
    spec.series.forEach(function (s) { all = all.concat(s.values); });
    var top = Math.max.apply(null, all) * 1.08;
    var step = niceStep(top), nt = Math.ceil(top / step), max = step * nt;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": box.getAttribute("data-label") || "" });
    var g = el("g", { transform: "translate(" + m.l + "," + m.t + ")" }, svg);

    // y grid + ticks
    var ax = el("g", { "class": "axis" }, g);
    for (var i = 0; i <= nt; i++) {
      var v = step * i, y = ih - ih * i / nt;
      if (i > 0) el("line", { "class": "gridline", x1: 0, x2: iw, y1: y, y2: y }, ax);
      var t = el("text", { x: -10, y: y + 4, "text-anchor": "end" }, ax);
      t.textContent = fmt(v, 0);
    }
    var ul = el("text", { x: -m.l + 2, y: -18, "class": "lbl" }, ax);
    ul.textContent = spec.unit;

    var n = spec.categories.length, k = spec.series.length;
    var band = iw / n, bw = Math.min(24, (band * 0.62) / k), gap = 2;
    var groupW = k * bw + (k - 1) * gap;
    // direct labels only where they fit beside each other; otherwise label series 1 only
    // (the legend, tooltip and data table carry every value)
    var labelW = (String(fmt(max, d)).length + 1) * 6.6;
    var labelAll = bw + gap >= labelW;
    var tip = document.createElement("div");
    tip.className = "chart-tip";
    box.appendChild(tip);

    spec.categories.forEach(function (cat, ci) {
      var gx = band * ci + (band - groupW) / 2;
      var lab = el("text", { x: band * ci + band / 2, y: ih + 22, "text-anchor": "middle" }, ax);
      lab.textContent = cat;
      var bars = [];
      spec.series.forEach(function (s, si) {
        var val = s.values[ci], h = ih * val / max, x = gx + si * (bw + gap);
        var b = el("path", { "class": "bar", d: colPath(x, ih - h, bw, h), fill: "var(--series-" + s.slot + ")" }, g);
        bars.push(b);
        // direct label at the column cap (sparse: two series × few categories)
        if (labelAll || si === 0) {
          var vt = el("text", { "class": "val", x: x + bw / 2, y: ih - h - 6, "text-anchor": "middle" }, g);
          vt.textContent = fmt(val, d);
        }
      });
      var hit = el("rect", { "class": "hit", x: band * ci, y: 0, width: band, height: ih + 26, tabindex: 0,
        "aria-label": cat + ": " + spec.series.map(function (s) { return s.name + " " + fmt(s.values[ci], d) + " " + spec.unit; }).join(", ") }, g);
      function show() {
        box.classList.add("hovering");
        bars.forEach(function (b) { b.classList.add("on"); });
        tip.innerHTML = "<b>" + cat + "</b><br>" + spec.series.map(function (s) {
          return s.name + ": <b>" + fmt(s.values[ci], d) + "</b> " + spec.unit;
        }).join("<br>");
        var r = svg.getBoundingClientRect(), sx = r.width / W;
        tip.style.left = ((m.l + band * ci + band / 2) * sx) + "px";
        tip.style.top = (m.t * sx + 8) + "px";
        tip.classList.add("show");
      }
      function hide() {
        box.classList.remove("hovering");
        bars.forEach(function (b) { b.classList.remove("on"); });
        tip.classList.remove("show");
      }
      hit.addEventListener("mouseenter", show);
      hit.addEventListener("mouseleave", hide);
      hit.addEventListener("focus", show);
      hit.addEventListener("blur", hide);
    });
    el("line", { "class": "baseline", x1: 0, x2: iw, y1: ih, y2: ih }, g);
    box.insertBefore(svg, tip);
  }

  var charts = document.querySelectorAll(".chart[data-chart]");
  Array.prototype.forEach.call(charts, render);
  var lastW = window.innerWidth, timer;
  window.addEventListener("resize", function () {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(timer);
    timer = setTimeout(function () {
      Array.prototype.forEach.call(charts, function (c) {
        var tip = c.querySelector(".chart-tip"); if (tip) tip.remove();
        render(c);
      });
    }, 150);
  });
})();

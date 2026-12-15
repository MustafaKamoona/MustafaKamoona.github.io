/* Mustafa A. Kamoona — site behaviour (no dependencies). */
(function () {
  "use strict";
  var root = document.documentElement;

  /* ---- theme toggle (preference kept per visitor; site works without it) ---- */
  var themeBtn = document.querySelector(".theme-btn");
  function currentTheme() {
    var t = root.getAttribute("data-theme");
    if (t) return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = currentTheme() === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) { /* storage unavailable */ }
      themeBtn.setAttribute("aria-label", next === "dark" ? "Switch to light theme" : "Switch to dark theme");
    });
  }

  /* ---- mobile navigation ---- */
  var menuBtn = document.querySelector(".menu-btn");
  var links = document.getElementById("nav-links");
  if (menuBtn && links) {
    menuBtn.addEventListener("click", function () {
      var open = links.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && links.classList.contains("open")) {
        links.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.focus();
      }
    });
  }

  /* ---- external links: always open in a new tab (safety net for future content) ---- */
  var host = window.location.hostname;
  Array.prototype.forEach.call(document.querySelectorAll("a[href]"), function (a) {
    var href = a.getAttribute("href");
    if (!/^https?:\/\//i.test(href)) return;               // internal, mailto:, tel:, anchors
    var url;
    try { url = new URL(href); } catch (e) { return; }
    if (url.hostname === host) return;
    a.setAttribute("target", "_blank");
    var rel = (a.getAttribute("rel") || "").split(/\s+/);
    ["noopener", "noreferrer"].forEach(function (r) { if (rel.indexOf(r) < 0) rel.push(r); });
    a.setAttribute("rel", rel.join(" ").trim());
    if (!a.querySelector(".sr-only.newtab")) {
      var s = document.createElement("span");
      s.className = "sr-only newtab";
      s.textContent = " (opens in a new tab)";
      a.appendChild(s);
    }
  });

  /* ---- footer year ---- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-year]"), function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  /* ---- figure lightbox ---- */
  var dlg = document.querySelector("dialog.lightbox");
  if (dlg && typeof dlg.showModal === "function") {
    var dImg = dlg.querySelector("img");
    var dCap = dlg.querySelector("p");
    Array.prototype.forEach.call(document.querySelectorAll(".fig-img"), function (btn) {
      btn.addEventListener("click", function () {
        var img = btn.querySelector("img");
        dImg.src = img.currentSrc || img.src;
        dImg.alt = img.alt;
        var cap = btn.closest("figure").querySelector("figcaption b");
        dCap.textContent = cap ? cap.textContent : "";
        dlg.showModal();
      });
    });
    dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest(".icon-btn")) dlg.close(); });
  }

  /* ---- tabs (WAI-ARIA tabs pattern; used by tools, figure explorer, topology selector) ---- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-tabs]"), function (wrap) {
    var tabs = Array.prototype.filter.call(wrap.querySelectorAll('[role="tab"]'), function (t) { return t.closest("[data-tabs]") === wrap; });
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab, panel = document.getElementById(t.getAttribute("aria-controls"));
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        if (panel) panel.hidden = !on;
      });
      if (focus) tab.focus();
      document.dispatchEvent(new CustomEvent("tabchange"));
    }
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () {
        select(t);
        if (wrap.hasAttribute("data-tabs-hash") && history.replaceState) history.replaceState(null, "", "#" + t.getAttribute("aria-controls"));
      });
      t.addEventListener("keydown", function (e) {
        var k = e.key, j = null;
        if (k === "ArrowRight" || k === "ArrowDown") j = (i + 1) % tabs.length;
        else if (k === "ArrowLeft" || k === "ArrowUp") j = (i - 1 + tabs.length) % tabs.length;
        else if (k === "Home") j = 0; else if (k === "End") j = tabs.length - 1;
        if (j !== null) { e.preventDefault(); select(tabs[j], true); }
      });
    });
    function fromHash() {
      var h = window.location.hash.slice(1);
      var pre = h && tabs.filter(function (t) { return t.getAttribute("aria-controls") === h; })[0];
      if (pre) { select(pre); var panel = document.getElementById(h); if (panel) panel.scrollIntoView({ block: "start" }); }
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
  });

  /* ---- pause/play for explanatory animations ---- */
  Array.prototype.forEach.call(document.querySelectorAll("[data-hero-pause]"), function (b) {
    b.addEventListener("click", function () {
      var host = b.closest(".flow-hero"), paused = host.classList.toggle("paused");
      b.setAttribute("aria-pressed", paused ? "true" : "false"); b.textContent = paused ? "Play animation" : "Pause animation";
    });
  });

  /* ---- publication filter ---- */
  var list = document.getElementById("pub-list");
  if (list) {
    var buttons = document.querySelectorAll(".seg button[data-filter]");
    var search = document.getElementById("pub-search");
    var empty = document.getElementById("pub-empty");
    var state = { type: "all", q: "" };
    function apply() {
      var shown = 0;
      Array.prototype.forEach.call(list.querySelectorAll(".pub-group"), function (g) {
        var groupShown = 0;
        Array.prototype.forEach.call(g.querySelectorAll(".pub"), function (p) {
          var okType = state.type === "all" || p.getAttribute("data-type") === state.type;
          var okQ = !state.q || p.textContent.toLowerCase().indexOf(state.q) >= 0;
          p.hidden = !(okType && okQ);
          if (!p.hidden) groupShown++;
        });
        g.hidden = groupShown === 0;
        shown += groupShown;
      });
      if (empty) empty.hidden = shown !== 0;
    }
    Array.prototype.forEach.call(buttons, function (b) {
      b.addEventListener("click", function () {
        state.type = b.getAttribute("data-filter");
        Array.prototype.forEach.call(buttons, function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
        apply();
      });
    });
    if (search) search.addEventListener("input", function () { state.q = search.value.trim().toLowerCase(); apply(); });
    if (window.location.hash) {
      var pre = document.querySelector('.seg button[data-filter="' + window.location.hash.slice(1) + '"]');
      if (pre) pre.click();
    }
  }
})();

/* Public site-wide visitor total. No analytics events or visitor identifiers. */
(function () {
  "use strict";
  if (window.location.hostname !== "mustafakamoona.github.io") return;
  var count = document.getElementById("site-visitor-count");
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || window.doNotTrack === "1") return;

  var flag = "site-visitor-counted-v1";
  var suffix = "/mustafakamoona.github.io/public-visitors-8e6c71";
  var api = "https://abacus.jasoncameron.dev/";
  var options = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" };

  async function update() {
    var counted = true; // If storage is blocked, show the total without adding repeated hits.
    try { counted = localStorage.getItem(flag) === "1"; } catch (_) {}
    if (counted && !count) return;
    var response = await fetch(api + (counted ? "get" : "hit") + suffix, options);
    var value;
    if (counted && response.status === 404) {
      value = 0;
    } else {
      if (!response.ok) return;
      value = (await response.json()).value;
      if (!Number.isSafeInteger(value) || value < 0) return;
      if (!counted) {
        try { localStorage.setItem(flag, "1"); } catch (_) {}
      }
    }
    if (count) count.textContent = new Intl.NumberFormat("en").format(value);
  }

  // Serialize two simultaneously opened tabs when the browser supports Web Locks.
  var request = navigator.locks && typeof navigator.locks.request === "function"
    ? navigator.locks.request(flag, update)
    : update();
  request.catch(function () {}); // The rest of the site does not depend on the counter.
})();

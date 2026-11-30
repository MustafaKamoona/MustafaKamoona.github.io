/* Educational P&ID explorer: select a tag to show its role. Data lives in #pid-data. */
(function () {
  "use strict";
  var box = document.getElementById("pid-info"), src = document.getElementById("pid-data");
  if (!box || !src) return;
  var data; try { data = JSON.parse(src.textContent); } catch (e) { return; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var LETTERS = { F: "Flow", P: "Pressure", L: "Level", T: "Temperature" };
  function show(tag) {
    var d = data[tag]; if (!d) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-tag]"), function (el) {
      var on = el.getAttribute("data-tag") === tag;
      el.classList.toggle("on", on);
      if (el.tagName === "BUTTON") el.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var first = tag.charAt(0), variable = LETTERS[first] ? LETTERS[first] + " (first letter " + first + ")" : "";
    box.innerHTML = '<h3>' + esc(tag) + "</h3>" + (variable ? '<p class="pid-var">' + esc(variable) + "</p>" : "") +
      "<dl><dt>What it is</dt><dd>" + esc(d.fn) + "</dd><dt>Signal</dt><dd>" + esc(d.sig) + "</dd><dt>Role in the loop</dt><dd>" + esc(d.role) + "</dd></dl>" +
      '<a class="btn sm primary" href="' + esc(d.link) + '">Open the related simulator or tool →</a>';
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-tag]"), function (el) {
    el.addEventListener("click", function () { show(el.getAttribute("data-tag")); });
    el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(el.getAttribute("data-tag")); } });
  });
})();

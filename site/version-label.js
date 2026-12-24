// Written by tools/version_guard_check.js --record from the VERSION line in site/page.js.
// Do not edit by hand: bump the version in site/page.js, then run --record.
(function () {
  var VERSION = "v1.3.502";
  function draw() {
    if (!document.body || document.querySelector(".version-label")) return;
    var d = document.createElement("div");
    d.className = "version-label";
    d.textContent = "bendang " + VERSION;
    document.body.appendChild(d);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", draw);
  else draw();
})();

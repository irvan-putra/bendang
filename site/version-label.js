// Written by tools/version_guard_check.js --record from the VERSION line in site/page.js.
// Do not edit by hand: bump the version in site/page.js, then run --record.
(function () {
  var VERSION = "v1.3.503";
  function draw() {
    if (!document.body || document.querySelector(".version-bar")) return;
    // The game page carries its own sticky header, which already shows the version.
    if (document.getElementById("maptop")) return;
    var bar = document.createElement("div");
    bar.className = "version-bar";
    var name = document.createElement("span");
    name.className = "version-bar-name";
    name.textContent = (document.title || "bendang").split(":")[0].trim();
    var ver = document.createElement("span");
    ver.className = "version-bar-ver";
    ver.textContent = VERSION;
    bar.appendChild(name);
    bar.appendChild(ver);
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", draw);
  else draw();
})();

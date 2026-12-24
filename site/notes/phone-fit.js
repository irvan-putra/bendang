(function () {
  var css =
    "@media(max-width:700px){" +
    "body:has(main){padding-left:0!important;padding-right:0!important}body:not(:has(main)){padding-left:14px!important;padding-right:14px!important;box-sizing:border-box}" +
    "main{margin-left:0!important;margin-right:0!important;max-width:none!important;padding-left:14px!important;padding-right:14px!important;box-sizing:border-box}" +
    "main .card,.card{margin-left:0!important;margin-right:0!important;padding:12px!important;max-width:100%!important;box-sizing:border-box}" +
    "main .card .card{padding:10px!important}" +
    ".scroll{overflow:visible!important}" +
    "table.pf-stack{display:block!important;width:100%!important;overflow:visible!important;border:0!important}" +
    "table.pf-stack thead,table.pf-stack tr.pf-head{display:none!important}" +
    "table.pf-stack,table.pf-fit{min-width:0!important;max-width:100%!important}" +
    "table.pf-stack tbody,table.pf-stack tr{display:block!important;width:auto!important}" +
    "table.pf-stack tr{border:1px solid #d5ddd9!important;border-radius:8px;margin:0 0 10px!important;padding:6px 10px!important;background:#fff}" +
    "table.pf-stack td,table.pf-stack th{display:block!important;border:0!important;padding:3px 0!important;white-space:normal!important;overflow-wrap:anywhere;min-width:0!important;width:auto!important;text-align:left!important}" +
    "table.pf-stack td[data-label]::before,table.pf-stack th[data-label]::before{content:attr(data-label);display:block;font:700 11px/1.3 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.03em;color:#176b60}" +
    "table.pf-fit{display:table!important;width:100%!important;table-layout:auto!important;overflow:visible!important;font-size:12px!important}" +
    "table.pf-fit td,table.pf-fit th{padding:4px 3px!important;white-space:normal!important;overflow-wrap:anywhere;min-width:0!important}" +
    "}";
  var base =
    ".permalink{margin-left:.55rem!important;padding:0 .4rem!important;border:1px solid transparent!important;border-radius:5px!important;background:none!important;color:#7d877f!important;font:inherit!important;font-size:.9rem!important;line-height:1.4!important;cursor:pointer;vertical-align:middle;width:auto!important;height:auto!important;min-width:0!important}" +
    ".permalink:hover,.permalink:focus-visible{border-color:#156c60!important;color:#156c60!important}";
  var st = document.createElement("style");
  st.id = "phone-fit";
  st.textContent = base + css;
  document.head.appendChild(st);
  function fit() {
    if (!window.matchMedia("(max-width:700px)").matches) return;
    document.querySelectorAll("table").forEach(function (t) {
      if (t.classList.contains("pf-stack") || t.classList.contains("pf-fit"))
        return;
      var rows = [].slice.call(t.rows);
      if (!rows.length) return;
      var head = rows[0],
        hc = [].slice.call(head.cells);
      var simple = !t.querySelector("[colspan],[rowspan]");
      var hasHead =
        hc.length &&
        hc.every(function (c) {
          return c.tagName === "TH";
        });
      if (rows.length > 14 || !simple || !hasHead) {
        t.classList.add("pf-fit");
        return;
      }
      var labels = hc.map(function (c) {
        return c.textContent.trim();
      });
      rows.slice(1).forEach(function (r) {
        [].forEach.call(r.cells, function (c, i) {
          if (labels[i]) c.setAttribute("data-label", labels[i]);
        });
      });
      head.classList.add("pf-head");
      t.classList.add("pf-stack");
    });
  }
  document.addEventListener("DOMContentLoaded", fit);
  window.addEventListener("load", function () {
    fit();
    setTimeout(fit, 400);
  });
})();

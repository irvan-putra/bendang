// bendang: copy-link buttons on section headings (moved out of index.html).
document.addEventListener("click", async (event) => {
  const button = event.target.closest(".permalink");
  if (!button) return;
  const original = button.textContent;
  const url =
    location.origin + location.pathname + "#" + button.dataset.section;
  try {
    await navigator.clipboard.writeText(url);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copy failed";
  }
  window.setTimeout(() => {
    button.textContent = original;
  }, 1600);
});

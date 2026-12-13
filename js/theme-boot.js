// Apply the saved theme before the first paint. This is a classic script, not a
// module, because a module's deferral would let the light theme flash first.
(() => {
  try {
    const stored = localStorage.getItem("stairline.theme");
    if (stored === "light" || stored === "dark") {
      document.documentElement.dataset.theme = stored;
    }
  } catch {
    // Storage can be unavailable in a private window; system colours still work.
  }
})();

// Apply what the visitor chose before the first paint. Without a choice, the page
// follows the device. The same choice holds in every open tab, and on a page that
// comes back with the Back button.
(function () {
  "use strict";

  const root = document.documentElement;

  function apply() {
    let theme = null;
    let motion = null;
    try {
      theme = localStorage.getItem("theme");
      motion = localStorage.getItem("motion");
    } catch {
      // Storage can be blocked in private windows. The settings of the device still work.
    }

    if (motion === "stop" || motion === "play") root.dataset.motion = motion;
    if (theme !== "light" && theme !== "dark") return;
    root.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.media = meta.dataset.scheme === theme ? "all" : "not all";
    });
  }

  apply();
  window.addEventListener("storage", apply);
  window.addEventListener("pageshow", (event) => { if (event.persisted) apply(); });
})();

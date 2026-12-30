// Behaviour shared by every page. The header, footer and links are plain HTML
// written by scripts/sync-shell.mjs, so the site works without this file.
(function () {
  "use strict";

  const root = document.documentElement;

  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  // The choice still applies to this page when storage is blocked.
  function remember(key, value) {
    root.dataset[key] = value;
    try {
      localStorage.setItem(key, value);
    } catch {}
  }

  function currentTheme() {
    return root.dataset.theme || (dark.matches ? "dark" : "light");
  }

  function labelToggle(toggle) {
    toggle.setAttribute("aria-label", currentTheme() === "dark" ? "Use the light theme" : "Use the dark theme");
  }

  // A picture with a day and a night version follows the chosen theme too.
  function matchPictures() {
    const { theme } = root.dataset;
    if (!theme) return;
    document.querySelectorAll("source[data-scheme]").forEach((source) => {
      source.dataset.media ??= source.media;
      source.media = theme === source.dataset.scheme ? source.dataset.media.replace("(prefers-color-scheme: dark)", "all") : "not all";
    });
  }
  matchPictures();

  function setTheme(theme) {
    remember("theme", theme);
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.media = meta.dataset.scheme === theme ? "all" : "not all";
    });
  }

  // The theme can also change on the device, in another tab or by the Back button.
  const toggles = document.querySelectorAll("[data-theme-toggle]");
  toggles.forEach((toggle) => {
    toggle.hidden = false;
    labelToggle(toggle);
    toggle.addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark"));
  });
  window.Site?.onTheme(() => {
    matchPictures();
    toggles.forEach(labelToggle);
  });

  // One switch for everything that moves on its own. kit.js reads the answer.
  document.querySelectorAll("[data-motion-toggle]").forEach((toggle) => {
    const moves = () => (root.dataset.motion ? root.dataset.motion === "play" : !calm.matches);
    const label = () => { toggle.textContent = moves() ? "Stop the motion" : "Start the motion"; };
    toggle.hidden = false;
    label();
    calm.addEventListener("change", label);
    new MutationObserver(label).observe(root, { attributeFilter: ["data-motion"] });
    toggle.addEventListener("click", () => remember("motion", moves() ? "stop" : "play"));
  });

  // Each button keeps its own word, so pressing it twice brings the word back.
  const labels = new WeakMap();

  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-copy]");
    if (!button) return;
    const label = labels.get(button) ?? { text: button.textContent, timer: 0 };
    labels.set(button, label);
    clearTimeout(label.timer);
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = "Copied";
    } catch {
      // Without the clipboard, select the text beside the button instead.
      const source = document.getElementById(button.getAttribute("aria-describedby")) ?? button.parentElement.querySelector("code");
      if (source) getSelection().selectAllChildren(source);
      button.textContent = source ? "Selected" : "Not copied";
    }
    label.timer = setTimeout(() => { button.textContent = label.text; }, 1600);
  });

  // Opened straight from the folder, a link to a directory shows a file list.
  if (location.protocol === "file:") {
    document.querySelectorAll('a[href$="/"], a[href*="/#"]').forEach((link) => {
      const href = link.getAttribute("href");
      if (!/^[a-z]+:/i.test(href)) link.setAttribute("href", href.replace(/\/(#.*)?$/, "/index.html$1"));
    });
  }
})();

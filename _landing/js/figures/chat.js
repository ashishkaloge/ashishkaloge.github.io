// The Velator chat on the work page. The clip is the public demo on velator.ai,
// filmed once for each theme. The still picture in the page shows how it ends. It
// stays when the clip cannot load or when the visitor wants less motion, and then
// the clip plays only on request.
(function () {
  "use strict";

  // The steps the demo names at the top of its window, and the second each begins.
  const STEPS = [["Describe", 0], ["Build", 10.8], ["Approve", 18.6]];

  function mount(host) {
    const { element, onTheme, still } = window.Site;
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.documentElement;
    const video = element("video", { loop: true, playsinline: true, preload: "none", "aria-hidden": "true", tabindex: "-1" });
    video.muted = true;
    const button = element("button", { class: "text-link chat__switch", type: "button", onclick: press });
    const steps = element("div", { class: "chat__steps", role: "group", "aria-label": "Steps of the demo" },
      ...STEPS.map(([name, second]) => element("button", { type: "button", "aria-label": `Show ${name}`, onclick: () => go(second) })));
    const clips = {};
    let light = "";
    let from = 0;
    let choice = null;
    let visible = false;

    function theme() {
      const chosen = root.dataset.theme;
      return (chosen ? chosen === "dark" : dark.matches) ? "night" : "day";
    }

    // A clip is fetched whole, so it can jump to a step on every server.
    async function load() {
      const wanted = theme();
      const file = `${host.dataset.clip}-${wanted}.mp4`;
      light = wanted;
      delete host.dataset.live;
      video.removeAttribute("src");
      clips[wanted] ??= fetch(file)
        .then((answer) => (answer.ok ? answer.blob() : Promise.reject(answer.status)))
        .then(URL.createObjectURL)
        .catch(() => file);
      const address = await clips[wanted];
      if (light !== wanted || video.src) return;
      video.src = address;
      sync();
    }

    function sync() {
      const wanted = choice ?? !(still() || navigator.connection?.saveData);
      button.textContent = wanted ? "Pause the demo" : "Play the demo";
      if (!wanted || !visible || document.hidden) return video.pause();
      if (light !== theme()) return load();
      if (!video.src) return;
      // A browser can refuse to start a clip by itself. Then the button starts it.
      video.play().catch((error) => { if (error.name === "NotAllowedError") { choice = false; sync(); } });
    }

    function press() {
      choice = button.textContent.startsWith("Play");
      sync();
    }

    function go(second) {
      choice = true;
      from = second;
      if (video.src) video.currentTime = second;
      sync();
    }

    video.addEventListener("loadedmetadata", () => { video.currentTime = from; });
    video.addEventListener("playing", () => { host.dataset.live = ""; });
    host.append(video, steps);
    host.parentElement.querySelector("figcaption").append(" ", button);
    new IntersectionObserver((entries) => {
      visible = entries.at(-1).isIntersecting;
      sync();
    }, { threshold: 0.3 }).observe(host);
    new MutationObserver(() => { choice = null; sync(); }).observe(root, { attributeFilter: ["data-motion"] });
    calm.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    // Both clips have the same length, so a new theme goes on at the same moment.
    onTheme(() => {
      if (!light || light === theme()) return;
      from = video.currentTime || from;
      light = "";
      video.removeAttribute("src");
      delete host.dataset.live;
      sync();
    });
    sync();
  }

  if (typeof window !== "undefined") window.Site.figure("chat", mount);
  if (typeof module !== "undefined") module.exports = { STEPS };
})();

// Shared tools for the interactive figures. Each figure registers itself with
// Site.figure(name, mount) and is mounted when it comes near the screen. The
// HTML inside [data-figure] is the readable version for visitors without
// JavaScript, and it stays if a figure cannot start.
(function () {
  "use strict";

  const root = document.documentElement;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const device = window.matchMedia("(prefers-color-scheme: dark)");
  const watchers = new Set();
  const fits = new Set();
  const mounts = new Map();
  const probe = document.createElement("span");
  probe.hidden = true;

  // Resolve a stylesheet colour for canvas work, so figures follow the theme.
  function color(name) {
    if (!probe.isConnected) document.body.append(probe);
    probe.style.forcedColorAdjust = "none";
    probe.style.color = `var(--${name})`;
    return getComputedStyle(probe).color;
  }

  function colors(...names) {
    return Object.fromEntries(names.map((name) => [name, color(name)]));
  }

  function fontStack(name) {
    return getComputedStyle(root).getPropertyValue(`--${name}`).trim();
  }

  function onTheme(callback) {
    watchers.add(callback);
    return () => watchers.delete(callback);
  }

  function announceTheme() {
    watchers.forEach((callback) => callback());
  }

  new MutationObserver(announceTheme).observe(root, { attributeFilter: ["data-theme"] });
  device.addEventListener("change", announceTheme);

  // True when the visitor stopped the moving pictures here, or asked the device
  // for less motion. Read it when it is needed, because both can change while the
  // page is open.
  function still() {
    const { motion: choice } = root.dataset;
    return choice ? choice === "stop" : motion.matches;
  }

  // Every loop looks at the new answer once. One with nothing to do stops again.
  const loops = new Set();
  function askLoops() {
    loops.forEach((start) => start());
  }
  new MutationObserver(askLoops).observe(root, { attributeFilter: ["data-motion"] });
  motion.addEventListener("change", askLoops);

  // A canvas that fills its host and stays sharp on dense screens. `resize`
  // runs before the first paint and whenever the size changes.
  function stage(host, { paint, resize, maxDpr = 2 } = {}) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    const size = { width: 0, height: 0, dpr: 1 };
    let queued = 0;
    host.append(canvas);

    function draw() {
      if (!size.width || !size.height) return;
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      paint?.(ctx, size);
    }

    function repaint() {
      queued ||= requestAnimationFrame(() => {
        queued = 0;
        draw();
      });
    }

    function fit() {
      const width = host.clientWidth;
      const height = host.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      if (!width || !height) return;
      if (width === size.width && height === size.height && dpr === size.dpr) return;
      Object.assign(size, { width, height, dpr });
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      resize?.(size);
      draw();
    }

    new ResizeObserver(fit).observe(host);
    fits.add(fit);
    onTheme(repaint);
    fit();
    return { canvas, ctx, size, draw, repaint };
  }

  // A window that moves to a sharper screen keeps its size, so no box reports it.
  function watchSharpness() {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", () => {
      fits.forEach((fit) => fit());
      watchSharpness();
    }, { once: true });
  }
  watchSharpness();

  // An animation loop that only runs while its host is on screen and the tab
  // is visible. Return false from tick to stop.
  function loop(host, tick) {
    let frame = 0;
    let last = 0;
    let wanted = false;
    let visible = false;

    function step(now) {
      // The browser can stamp the first frame with a time from before the loop was
      // started, so that frame counts as an ordinary one. Without any time a figure
      // would see nothing move and stop again.
      const seconds = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      frame = requestAnimationFrame(step);
      if (tick(seconds, now) === false) stop();
    }

    function sync() {
      const run = wanted && visible && !document.hidden;
      if (run && !frame) {
        last = 0;
        frame = requestAnimationFrame(step);
      } else if (!run && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    }

    function start() {
      wanted = true;
      sync();
    }

    function stop() {
      wanted = false;
      sync();
    }

    new IntersectionObserver((entries) => {
      visible = entries.at(-1).isIntersecting;
      sync();
    }).observe(host);
    document.addEventListener("visibilitychange", sync);
    loops.add(start);
    return { start, stop, get running() { return Boolean(frame); } };
  }

  // Pointer position inside an element, in CSS pixels.
  function point(event, element) {
    const box = element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function element(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
      if (value === false || value == null) continue;
      if (name === "class") node.className = value;
      else if (name === "text") node.textContent = value;
      else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value === true ? "" : value);
    }
    node.append(...children.filter((child) => child != null));
    return node;
  }

  function figure(name, mount) {
    mounts.set(name, mount);
  }

  // Without its script a figure keeps the still picture that is in the page.
  function start(host) {
    const mount = mounts.get(host.dataset.figure);
    if (!mount) return;
    try {
      if (mount(host) !== false) host.dataset.ready = "";
    } catch (error) {
      console.error(`Figure "${host.dataset.figure}" did not start`, error);
    }
  }

  // A figure starts a little before it comes on the screen. Starting it can
  // change the height of the page, so those above the reader never wait. After a
  // reload, or on a link into the middle of a page, they start before the browser
  // looks for the place to go to.
  function mountFigures() {
    const watch = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        watch.unobserve(entry.target);
        start(entry.target);
      });
    }, { rootMargin: "99999px 0px 500px" });
    const returning = performance.getEntriesByType("navigation")[0]?.type !== "navigate";
    const target = document.getElementById(location.hash.slice(1));
    document.querySelectorAll("[data-figure]").forEach((host) => {
      const above = target && host.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING;
      if (returning || above) start(host);
      else watch.observe(host);
    });
  }

  window.Site = { data: {}, color, colors, element, figure, fontStack, loop, onTheme, point, stage, still };

  // Deferred scripts all run before this event, so every figure is registered.
  if (document.readyState === "complete") mountFigures();
  else document.addEventListener("DOMContentLoaded", mountFigures);
})();

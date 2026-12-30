import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../_landing/js/kit.js", import.meta.url), "utf8");

// A small stand-in for the browser. Frames and scrolling only happen when a test
// asks for them.
function browser({ hosts = [], hash = "", target = null, navigation = "navigate" } = {}) {
  const frames = [];
  const ready = [];
  const observers = [];
  const errors = [];
  const query = { matches: false, addEventListener() {} };

  class IntersectionObserver {
    constructor(callback) {
      this.callback = callback;
      this.seen = new Set();
      observers.push(this);
    }

    observe(element) {
      this.seen.add(element);
    }

    unobserve(element) {
      this.seen.delete(element);
    }
  }

  const context = {
    IntersectionObserver,
    MutationObserver: class { observe() {} },
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    cancelAnimationFrame(id) {
      frames[id - 1] = null;
    },
    console: { error: (...words) => errors.push(words.join(" ")) },
    document: {
      documentElement: {},
      hidden: false,
      readyState: "interactive",
      addEventListener: (type, callback) => type === "DOMContentLoaded" && ready.push(callback),
      createElement: () => ({}),
      getElementById: (id) => (id && target?.id === id ? target : null),
      querySelectorAll: () => hosts,
    },
    location: { hash },
    performance: { getEntriesByType: () => [{ type: navigation }], now: () => 1000 },
    requestAnimationFrame: (callback) => frames.push(callback),
    window: { matchMedia: () => query },
  };
  vm.runInNewContext(code, context);

  return {
    Site: context.window.Site,
    errors,
    load: () => ready.forEach((callback) => callback()),
    show(element) {
      observers.filter(({ seen }) => seen.has(element))
        .forEach((observer) => observer.callback([{ isIntersecting: true, target: element }]));
    },
    // Runs the frame that is waiting, if there is one, at a time in milliseconds.
    frame(now) {
      const index = frames.findLastIndex(Boolean);
      const callback = frames[index];
      frames.fill(null);
      callback?.(now);
      return Boolean(callback);
    },
  };
}

// A figure in the page at a height, which says when it starts.
const place = (name, top) => ({ dataset: { figure: name }, compareDocumentPosition: (other) => (other.top > top ? 4 : 2) });

test("a loop gives every frame some time, also the first one", () => {
  const { Site, frame, show } = browser();
  const host = {};
  const steps = [];
  const loop = Site.loop(host, (seconds) => { steps.push(seconds); });
  loop.start();
  assert.equal(frame(995), false, "nothing runs before the figure is on the screen");
  show(host);

  // The clock says 1000 and the browser stamps the first frame a little earlier.
  frame(995);
  frame(1011);
  frame(9000);
  assert.deepEqual(steps.map((step) => Number(step.toFixed(4))), [0.0167, 0.016, 0.05]);
});

test("a loop that came to rest starts again and moves", () => {
  const { Site, frame, show } = browser();
  const host = {};
  let at = 0;
  let goal = 1;
  const loop = Site.loop(host, (seconds) => {
    const before = at;
    at += Math.min(1, seconds * 30) * (goal - at);
    return at - before > 0.001;
  });
  show(host);
  for (const next of [1, 2]) {
    goal = next;
    loop.start();
    for (let now = 995; frame(now) && now < 3000; now += 16);
    assert.equal(loop.running, false);
    assert.ok(Math.abs(at - goal) < 0.01, `it stopped at ${at} on the way to ${goal}`);
  }
});

test("a figure starts when the reader comes near it", () => {
  const host = place("near", 10);
  const page = browser({ hosts: [host] });
  page.Site.figure("near", () => {});
  page.load();
  assert.equal("ready" in host.dataset, false);
  page.show(host);
  assert.equal("ready" in host.dataset, true);
});

test("a link into the page and a reload start the figures above first", () => {
  const hosts = () => [place("above", 10), place("below", 30)];
  const started = (options) => {
    const list = hosts();
    const page = browser({ hosts: list, ...options });
    ["above", "below"].forEach((name) => page.Site.figure(name, () => {}));
    page.load();
    return list.filter(({ dataset }) => "ready" in dataset).map(({ dataset }) => dataset.figure);
  };
  assert.deepEqual(started({}), []);
  assert.deepEqual(started({ hash: "#gate", target: { id: "gate", top: 20 } }), ["above"]);
  assert.deepEqual(started({ hash: "#gone" }), []);
  assert.deepEqual(started({ navigation: "reload" }), ["above", "below"]);
  assert.deepEqual(started({ navigation: "back_forward" }), ["above", "below"]);
});

test("the still picture stays when a figure cannot start", () => {
  const hosts = [place("missing", 1), place("broken", 2), place("refuses", 3), place("works", 4)];
  const page = browser({ hosts, navigation: "reload" });
  page.Site.figure("broken", () => { throw new Error("no canvas"); });
  page.Site.figure("refuses", () => false);
  page.Site.figure("works", () => {});
  page.load();
  assert.deepEqual(hosts.filter(({ dataset }) => "ready" in dataset).map(({ dataset }) => dataset.figure), ["works"]);
  assert.equal(page.errors.length, 1);
  assert.match(page.errors[0], /"broken" did not start/);
});

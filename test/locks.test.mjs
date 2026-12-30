import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { section } from "./section.mjs";

const require = createRequire(import.meta.url);
const { DRAUGHT, END, FLOORS, GATES, HULL, LEGS, OUT, RESTS, STEPS, TIMES, UPPER, levels, part, pose, pour, stepAt, view, voyage } = require("../_landing/js/figures/locks.js");

const here = new URL("..", import.meta.url);
// The section, in the page or still as a part of its own.
const partial = section("index.html", "velator");
const script = readFileSync(new URL("_landing/js/figures/locks.js", here), "utf8");
const near = (a, b, by = 0.02) => Math.abs(a - b) <= by;
const moments = Array.from({ length: Math.round(END * 100) + 1 }, (_, i) => i / 100);

// Runs the voyage like the page does, sixty times a second, and looks at every moment.
function run(trip, look = () => {}, most = 60) {
  let seconds = 0;
  while (trip.tick(1 / 60)) {
    seconds += 1 / 60;
    look(trip);
    assert.ok(seconds < most, "the ship never arrives");
  }
  return seconds;
}

test("a gate only moves when the water stands level on both sides", () => {
  for (const time of moments) {
    const { water, open } = pose(time);
    const all = levels(water);
    open.forEach((share, i) => {
      if (share > 0.001) assert.ok(near(all[i], all[i + 1]), `gate ${i} at ${time} between ${all[i]} and ${all[i + 1]}`);
    });
  }
});

test("a valve only lets water through while its gate and the others next to it are shut", () => {
  for (const time of moments) {
    for (const way of [1, -1]) {
      const { open, valves } = pose(time, way);
      valves.forEach((flow, i) => {
        if (flow > 0.05) assert.ok(open[i] < 0.02, `gate ${i} at ${time}`);
        assert.ok(flow >= 0 && flow <= 1);
      });
    }
  }
});

test("the ship never goes through a shut gate", () => {
  for (const time of moments) {
    const { x, open } = pose(time);
    GATES.forEach((gate, i) => {
      if (Math.abs(x - gate) < HULL / 2 + 1) assert.ok(open[i] > 0.9, `gate ${i} is ${open[i]} open at ${time}, ship at ${x}`);
    });
  }
});

test("there is always water under the keel", () => {
  for (const time of moments) {
    const { x, water, float } = pose(time);
    const from = part(x - HULL / 2 + 2);
    const to = part(x + HULL / 2 + 2.6); // the step under each gate begins a little before it
    for (let i = from; i <= to; i += 1) {
      assert.ok(float - DRAUGHT > FLOORS[i] + 1, `part ${i} at ${time}`);
      assert.ok(near(levels(water)[i], float, 0.05), `the ship lies on two levels at ${time}`);
    }
  }
});

test("on the way up water only runs down, and none is lost", () => {
  for (let i = 1; i < moments.length; i += 1) {
    const [a, b] = [pose(moments[i - 1]).water, pose(moments[i]).water];
    const leg = LEGS[Math.min(LEGS.length - 1, TIMES.findLastIndex((from) => from <= moments[i - 1]))];
    const change = b.map((level, k) => level - a[k]);
    // The chamber that gives is always higher than the one that gets.
    change.forEach((more, k) => {
      if (more > 1e-9) assert.ok(levels(b)[k + 2] > b[k] - 1e-6, `chamber ${k} at ${moments[i]}`);
    });
    if (leg.by?.[0] === 1 || leg.by?.[0] === 2) assert.ok(Math.abs(change.reduce((sum, more) => sum + more)) < 1e-9);
  }
});

test("the water starts slowly, slows down at the end and arrives", () => {
  assert.equal(pour(0), 0);
  assert.equal(pour(1), 1);
  let last = 0;
  for (let t = 0.01; t <= 1; t += 0.01) {
    assert.ok(pour(t) > last);
    last = pour(t);
  }
  assert.ok(pour(0.1) < 0.1 && 1 - pour(0.9) < 0.05);
});

test("the end of a leg is the beginning of the next one", () => {
  RESTS.forEach(({ x, water, open }, i) => {
    const at = pose(TIMES[i]);
    assert.ok(near(at.x, x), `x at ${i}`);
    at.water.forEach((level, k) => assert.ok(near(level, water[k]), `water ${k} at ${i}`));
    at.open.forEach((share, k) => assert.ok(near(share, open[k]), `gate ${k} at ${i}`));
  });
  const [last, first] = [pose(END), RESTS[0]];
  assert.ok(near(last.x, first.x));
  last.water.forEach((level, k) => assert.ok(near(level, first.water[k])));
  last.open.forEach((share, k) => assert.ok(near(share, first.open[k])));
});

test("a visitor climbs the whole hill with one button, one step after another", () => {
  const trip = voyage();
  const labels = [];
  const said = [];
  for (let i = 0; i <= 5; i += 1) {
    labels.push(trip.next.label);
    said.push(trip.step);
    assert.ok(trip.press());
    const seconds = run(trip);
    assert.ok(seconds > 2 && seconds < 7.5, `${seconds} s`);
  }
  assert.deepEqual(labels, ["Let the ship in", "Let the water in", "Let the water in", "Let the water in", "I confirm", "Start again"]);
  assert.deepEqual(said, [0, 1, 2, 3, 4, 4]);
  assert.equal(trip.time, 0);
  assert.equal(trip.step, 0);
  assert.deepEqual(trip.next, { label: "Let the ship in", ready: true });
});

test("presses during a movement are kept, but never the word at the last gate", () => {
  const trip = voyage();
  for (let i = 0; i < 12; i += 1) trip.press();
  run(trip);
  assert.equal(trip.goal, 4);
  assert.deepEqual(trip.pose.water, RESTS[4].water);
  assert.deepEqual(trip.next, { label: "I confirm", ready: true });
  trip.press();
  trip.tick(0.1);
  assert.equal(trip.next.ready, false);
  assert.equal(trip.press(), false);
  run(trip);
  assert.equal(trip.next.label, "Start again");
});

test("a press on a step brings the ship there from anywhere, also in the middle of a movement", () => {
  for (const from of [0, 1, 2, 3, 4, 5]) {
    for (const to of [0, 1, 2, 3, 4]) {
      const trip = voyage();
      trip.go(from);
      run(trip);
      trip.go((to + 2) % 5);
      for (let i = 0; i < 40; i += 1) trip.tick(1 / 60);
      trip.go(to);
      const seconds = run(trip);
      assert.equal(trip.step, to, `from ${from} to ${to}`);
      assert.ok(seconds < 9, `${seconds} s from ${from} to ${to}`);
    }
  }
});

test("a step chosen while the ship goes back to the start is remembered", () => {
  const trip = voyage();
  trip.go(5);
  run(trip);
  trip.press();
  for (let i = 0; i < 60; i += 1) trip.tick(1 / 60);
  trip.go(3);
  run(trip);
  assert.equal(trip.step, 3);
});

test("without motion the ship stands at the end of each step at once", () => {
  const trip = voyage();
  for (let place = 1; place <= 5; place += 1) {
    trip.press();
    trip.land();
    assert.equal(trip.time, TIMES[place]);
    assert.equal(trip.moving, false);
  }
  trip.press();
  trip.land();
  assert.equal(trip.time, 0);
  assert.equal(trip.moving, false);
});

test("the step on the page is the one where the ship is", () => {
  assert.deepEqual(RESTS.map((_, i) => stepAt(TIMES[i])), [0, 1, 2, 3, 4, 4]);
  assert.equal(stepAt(END), 0);
  assert.equal(levels(RESTS[4].water).at(-1), UPPER);
});

test("the last step stays marked until the ship is out of sight, then the first one is", () => {
  const said = moments.filter((time) => time >= TIMES[OUT]).map((time) => ({ step: stepAt(time), x: pose(time).x }));
  assert.deepEqual([...new Set(said.map(({ step }) => step))], [4, 0]);
  const first = said.find(({ step }) => step === 0);
  assert.ok(first.x - HULL / 2 > 160 || first.x + HULL / 2 < -160, `the ship is at ${first.x}`);
});

test("a narrow screen stands still while a lock fills, and always shows the whole ship", () => {
  for (const time of moments) {
    const { from, to, way } = view(time);
    const { leg, t } = { leg: LEGS.findLast((_, i) => TIMES[i] <= time), t: time - TIMES.findLast((begin) => begin <= time) };
    if (leg?.fill && leg.sail && t < leg.sail[0]) assert.equal(way, 0, `the view moves at ${time}`);
    assert.ok(way >= 0 && way <= 1);
    assert.ok(from.see[0] < from.see[1] && to.see[0] < to.see[1]);
  }
  RESTS.forEach(({ x, see, base, water }, i) => {
    assert.ok(see[0] <= x - HULL / 2 + 2 && see[1] >= x + HULL / 2, `place ${i}`);
    assert.ok(see[1] - see[0] <= 93, "a phone shows 93 metres");
    const { float } = pose(TIMES[i]);
    assert.ok(float - base >= 0 && float - base <= 16, `the ship stands ${float - base} m above the usual height at ${i}`);
    assert.equal(water.length, 3);
  });
});

test("the section has a button for each step, the main action and the window", () => {
  assert.equal(partial.match(/data-locks-step/g).length, STEPS.length);
  for (const hook of ["data-locks-next", "data-locks-answer", "data-locks-open", "data-locks-window"]) assert.equal(partial.match(new RegExp(hook, "g")).length, 1, hook);
  assert.match(partial, /role="status"[^>]*data-locks-answer>You see how the rules behave on past prices\. The past does not tell the future\.</);
  assert.match(partial, /id="velator"/);
  // The page begins with the step of the still picture.
  assert.ok(partial.includes(STEPS[2]));
  assert.match(partial, /data-locks-step aria-current="step" disabled>Test it on past prices/);
  assert.match(STEPS[4], /Approval mode/);
});

test("the words keep the promises of the brief", () => {
  const text = partial.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const all = [text, ...STEPS, ...RESTS.map(({ next }) => next)].join(" ");
  assert.doesNotMatch(all, /\b(profit|loss|losses|money|returns?|earn|guaranteed|signals?)\b/i);
  assert.doesNotMatch(all, /[;:–—]/);
  assert.doesNotMatch(all, /\b\w+n't\b|\b(it's|that's|you're|i'm)\b/i);
  const lead = partial.match(/<p class="lead">([^<]+)</)[1];
  assert.ok(lead.split(/\s+/).length <= 35, `${lead.split(/\s+/).length} words`);
  const [, first, second] = partial.match(/<h2[^>]*>([^<]+)<em>([^<]+)</);
  assert.ok(first.split(/\s+/).length <= 8 && second.split(/\s+/).length <= 8);
});

test("every picture that the section and the script name is there", () => {
  const files = [...partial.matchAll(/(_landing\/[\w/.-]+)/g)].map(([, file]) => file).filter((file) => /\.\w+$/.test(file));
  for (const [, name] of script.matchAll(/"([\w-]+\{light\}(?:\{size\})?\.webp)"/g)) {
    for (const light of ["day", "night"]) for (const size of name.includes("{size}") ? ["", "-half"] : [""]) files.push(`_landing/assets/locks/${name.replace("{light}", light).replace("{size}", size)}`);
  }
  assert.ok(files.length > 12);
  for (const file of new Set(files)) assert.ok(existsSync(new URL(file, here)), file);
});

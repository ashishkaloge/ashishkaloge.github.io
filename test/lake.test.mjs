import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { section } from "./section.mjs";

const require = createRequire(import.meta.url);
const { views } = require("../_landing/js/data/lake.js");
const { BREATH, DIP, FULL, HIDDEN, LOW, NAME, PULL, STANDS, STEP, afloat, dry, follow, lower, project, stands } = require("../_landing/js/figures/lake.js");

const TOP = 25.5; // the flat tops of the letters, in metres
const HILLS = 29.5; // the small hills on the letters, which come out first
// The section stands at the end of the home page. Before it is built in, it lies beside the site.
const partial = section("index.html", "lake");
const there = (file) => existsSync(new URL(`../_landing/assets/lake/${file}.webp`, import.meta.url));
const near = (a, b, by) => Math.abs(a - b) <= by;

// Lets the water go from one level to another and notes the level of every frame.
function run(from, target, fps = 60, seconds = 12) {
  const levels = [from];
  let water = { level: from, speed: 0 };
  for (let i = 0; i < seconds * fps; i += 1) {
    water = follow(water, target, 1 / fps);
    levels.push(water.level);
  }
  return levels;
}

// The point where the line of sight through a pixel meets the water.
function seen({ ray, eye }, [x, y], level) {
  const way = [0, 3, 6].map((row) => ray[row] * x + ray[row + 1] * y + ray[row + 2]);
  const far = (level - eye[2]) / way[2];
  return eye.map((value, i) => value + way[i] * far);
}

test("the water follows with weight and comes to rest without swinging", () => {
  const levels = run(FULL, LOW);
  levels.slice(1).forEach((level, i) => assert.ok(level <= levels[i] + 1e-9 && level >= LOW - 1e-9));
  assert.equal(levels.at(-1), LOW);
  const half = levels.findIndex((level) => level <= (FULL + LOW) / 2) / 60;
  assert.ok(half > 0.9 && half < 1.8, `half of the way took ${half} seconds`);
});

test("the water moves the same on a slow and on a fast screen", () => {
  const slow = run(FULL, LOW, 20, 2).at(-1);
  const fast = run(FULL, LOW, 120, 2).at(-1);
  assert.ok(near(slow, fast, 0.15), `${slow} and ${fast}`);
});

test("a new target in the middle of a movement changes the way without a jump", () => {
  let water = { level: FULL, speed: 0 };
  for (let i = 0; i < 60; i += 1) water = follow(water, LOW, 1 / 60);
  const before = water;
  water = follow(water, FULL, 1 / 60);
  assert.ok(near(water.level, before.level, 0.3));
  for (let i = 0; i < 900; i += 1) water = follow(water, FULL, 1 / 60);
  assert.equal(water.level, FULL);
});

test("on arrival the water sinks by itself, shows the first small hills and comes back", () => {
  const down = run(FULL, FULL - DIP, 60, BREATH);
  let water = { level: down.at(-1), speed: (down.at(-1) - down.at(-2)) * 60 };
  const levels = [...down];
  for (let i = 0; i < 480; i += 1) {
    water = follow(water, FULL, 1 / 60);
    levels.push(water.level);
  }
  const deepest = Math.min(...levels);
  assert.ok(deepest < HILLS - 0.4, `it only sank to ${deepest}`);
  assert.ok(deepest > TOP + 2, `the name showed at ${deepest}`);
  assert.equal(levels.at(-1), FULL);
});

test("the first hills come out after a fifth of the way and the name stands at half of it", () => {
  const share = (level) => (FULL - level) / (FULL - LOW);
  assert.ok(share(HILLS) > 0.1 && share(HILLS) < 0.25);
  assert.ok(share(STANDS) <= 0.5 && STANDS < TOP - 2, "the tops stand well out of the water");
  assert.ok(HIDDEN > STANDS + 2 && HIDDEN >= TOP, "the sentence stays until the tops are covered");
});

test("the ground dries behind the water and is never drier than the water allows", () => {
  let damp = FULL;
  for (let i = 0; i < 2400; i += 1) {
    const next = dry(damp, LOW, 1 / 60);
    assert.ok(next <= damp && next > LOW);
    damp = next;
  }
  assert.ok(near(damp, LOW + 0.7, 0.05));
  assert.equal(dry(LOW, FULL, 1), FULL + 0.7);
});

test("the sentences change once on the way down and once on the way up", () => {
  const turns = (levels) => {
    let named = levels[0] < TOP;
    return levels.filter((level) => stands(level, named) !== named && ((named = !named), true)).length;
  };
  assert.equal(turns(run(FULL, LOW)), 1);
  assert.equal(turns(run(LOW, FULL)), 1);
  assert.equal(stands(TOP, false), false);
  assert.equal(stands(TOP, true), true);
  assert.match(PULL, /float/);
  assert.match(NAME, /contour/);
});

test("four old shore lines show on every letter when the lake is low", () => {
  const lines = [];
  for (let line = FULL - STEP; line > LOW; line -= STEP) if (line < TOP) lines.push(line);
  assert.deepEqual(lines, [24, 21, 18, 15]);
  assert.ok((FULL - TOP) / (FULL - LOW) < 0.5, "the name shows in the first half of the way");
});

test("the page says the same as the script", () => {
  const words = partial.match(/data-lake-words>([^<]+)</)[1];
  assert.equal(words, NAME);
  assert.match(partial, new RegExp(`max="${FULL - LOW}"[^>]*value="${FULL - LOW}"[^>]*aria-valuetext="Full"`));
  assert.match(partial, new RegExp(`Each line lies ${STEP} metres below the last one`));
  for (const part of ["words", "desk", "range", "value", "fill", "float"]) assert.ok(partial.includes(`data-lake-${part}`), part);
  assert.match(partial, /<label for="lake-level">/);
});

test("every still picture of the page is there, for a full and for a low lake", () => {
  const files = [...partial.matchAll(/assets\/lake\/([\w-]+)\.webp/g)].map((match) => match[1]);
  assert.equal(new Set(files).size, 8);
  assert.deepEqual(files.filter((file) => !there(file)), []);
  for (const [source] of partial.matchAll(/<source[^>]+>/g)) assert.equal(source.includes("data-lake-full"), source.includes("-full.webp"), source);
});

test("the slider says the level in plain words", () => {
  assert.equal(lower(FULL), "Full");
  assert.equal(lower(FULL - 1), "1 metre lower");
  assert.equal(lower(LOW), "20 metres lower");
});

for (const [name, view] of Object.entries(views)) {
  test(`${name}: a pixel and a point on the water belong together at every level`, () => {
    const [width, height] = view.size;
    for (const level of [FULL, 22, LOW]) {
      for (const at of [[0.1, 0.7], [0.5, 0.8], [0.9, 0.95]].map(([x, y]) => [x * width, y * height])) {
        const back = project(view.camera, seen(view, at, level));
        assert.ok(near(back[0], at[0], 0.2) && near(back[1], at[1], 0.2), `${at} came back as ${back}`);
      }
    }
  });

  test(`${name}: the float goes down in the picture and stays on the water`, () => {
    const way = [33, 28, 23, 18, 13].map((level) => afloat(view, level, level));
    way.slice(1).forEach(([, y], i) => assert.ok(y > way[i][1]));
    way.forEach(([x, y]) => assert.ok(x > 0 && x < view.size[0] && y > 0 && y < view.size[1]));
    assert.ok(way.at(-1)[1] - way[0][1] > view.size[1] * 0.08, "the way is long enough for a finger");
    assert.deepEqual(afloat(view, FULL, LOW), afloat(view, LOW, LOW), "it waits for the water on the way up");
    assert.ok(near(afloat(view, (FULL + LOW) / 2, (FULL + LOW) / 2)[2], 1, 0.02));
  });

  test(`${name}: every picture is there for day and night`, () => {
    const files = [`${name}-ground-raw`, `${name}-posts-raw`];
    for (const light of ["day", "night"]) {
      for (const part of ["", "low-", "full-", "float-", "image-", "front-"]) files.push(`${name}-${part}${light}`);
      files.push(`${name}-${light}-half`, `${name}-front-${light}-half`);
    }
    assert.deepEqual(files.filter((file) => !there(file)), []);
  });

  test(`${name}: the moon and the lamps are ready for the shader`, () => {
    assert.ok(near(Math.hypot(...view.moon), 1, 1e-3) && view.moon[2] > 0);
    assert.equal(view.lamps.length, 32);
    for (let i = 0; i < 32; i += 4) if (view.lamps[i + 3]) assert.ok(view.lamps[i + 2] > FULL, "a lamp stands above the full lake");
    assert.ok(view.lantern.length === 4 && view.lantern[2] > 0 && view.lantern[3] > 0, "the float carries a lamp above the water");
    const [x, y, width, height] = view.front;
    assert.ok(x >= 0 && y >= 0 && x + width <= view.size[0] && y + height <= view.size[1]);
  });
}

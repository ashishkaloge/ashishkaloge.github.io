import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { section } from "./section.mjs";

const { dateAt, depthOf, layersOf, monthsDown, nearest, pace, reach, restOf, sayDate, stopsOf } = createRequire(import.meta.url)("../_landing/js/figures/ground.js");

const page = section("about/index.html", "ground");
const script = readFileSync(new URL("../_landing/js/figures/ground.js", import.meta.url), "utf8");
const pictures = JSON.parse(readFileSync(new URL("../_landing/js/data/ground.js", import.meta.url), "utf8").match(/= (\{.*\});/)[1]);

const ground = page.match(/datetime="([\d-]+)" data-ground/)[1];
const times = (html) => [...html.matchAll(/datetime="([\d-]+)"/g)].map(([, date]) => date);
const entries = [...page.matchAll(/<li class="ground__layer" id="([\w-]+)"[\s\S]*?<\/li>/g)].map(([html, id]) => ({
  id,
  period: times(html.match(/<span data-period>([\s\S]*?)<\/span>/)[1]),
  events: times(html.match(/<dl class="ground__dates">([\s\S]*?)<\/dl>/)?.[1] ?? "").map((date) => reach(date, ground)),
  words: /<\/h2>\s*<p>/.test(html),
}));
const layers = layersOf(entries.map(({ period }) => period), ground).map((layer, i) => ({ ...entries[i], ...layer }));
const rock = layers.at(-1).top;
const months = monthsDown(ground, rock);
const counts = [...page.matchAll(/<time datetime="([\d-]+)">[^<]+<\/time><\/th><td data-n>(\d+)</g)].map(([, month, n]) => [month, Number(n)]);
const stops = stopsOf(layers.flatMap(({ events }) => events), months, rock + 0.4);

test("one month is one metre, with 28 days or with 31", () => {
  for (const [from, to] of [["2026-02-01", "2026-03-01"], ["2026-12-01", "2027-01-01"], ["2024-02-01", "2024-03-01"]]) assert.equal(depthOf(from, to), 1);
  assert.equal(depthOf("2025-06-15", "2026-06-15"), 12);
});

test("a depth leads back to its date", () => {
  for (const date of ["2026-12-29", "2026-10-28", "2026-03-31", "2026-03-01", "2025-02-19"]) assert.equal(dateAt(depthOf(date, ground), ground), date);
  assert.equal(sayDate("2025-02-19"), "19 February 2025");
});

test("a month covers its whole metre and a day is one point", () => {
  const month = reach("2026-10", ground);
  assert.ok(Math.abs(month.bottom - month.top - 1) < 1e-9);
  const day = reach("2026-10-08", ground);
  assert.equal(day.top, day.bottom);
  assert.ok(day.top > month.top && day.top < month.bottom);
  assert.equal(reach("2026-12", ground).top, 0);
});

test("the layers follow each other from the ground to the rock without a gap", () => {
  assert.deepEqual(layers.map(({ id }) => id), ["borelog-maps", "borelog-launch", "borelog-guards", "borelog-first", "borelog-private", "borelog-bedrock"]);
  assert.deepEqual(layers.map(({ top }) => top.toFixed(2)), ["0.00", "2.90", "3.90", "5.90", "7.90", "22.26"]);
  for (let i = 1; i < layers.length; i += 1) assert.ok(Math.abs(layers[i].top - layers[i - 1].bottom) < 1e-9, `layer ${i}`);
  assert.equal(layers.at(-1).bottom, null);
  layers.forEach(({ events, top, bottom, id }) => events.forEach((event) => {
    assert.ok(event.top >= top - 1e-9 && event.bottom <= bottom + 1e-9, `a date is outside of ${id}`);
  }));
});

test("the hole passes every month once", () => {
  assert.equal(months.length, 23);
  assert.deepEqual([months[0].month, months.at(-1).month], ["2026-12", "2025-02"]);
  assert.ok(Math.abs(months.at(-1).bottom - depthOf("2025-02-19", ground)) < 1e-9);
});

test("the commit counts in the words are the sums of the table", () => {
  const sum = (rows) => rows.reduce((total, [, n]) => total + n, 0);
  const [, all, latest] = page.match(/Of my (\d+) public commits, (\d+) are here/).map(Number);
  assert.equal(sum(counts), all);
  assert.equal(sum(counts.filter(([month]) => month >= entries[0].period[0])), latest);
});

test("the sampler can stop at every date, in every month and in the rock", () => {
  layers.forEach(({ events }) => events.forEach(({ top, bottom }) => assert.ok(stops.includes((top + bottom) / 2))));
  months.forEach(({ month, top, bottom }) => assert.ok(stops.some((stop) => stop > top + 1e-6 && stop <= bottom + 1e-9), month));
  assert.deepEqual(stops, [...stops].sort((a, b) => a - b));
  assert.equal(stops.at(-1), rock + 0.4);
});

test("a button brings the sampler into the layer that it names", () => {
  layers.forEach((layer) => {
    const rest = restOf(layer, stops);
    assert.ok(rest > layer.top && rest < (layer.bottom ?? 99), layer.id);
  });
});

test("a thrown sampler stops at its place and never runs past it", () => {
  for (const [from, to, thrown] of [[2, rock, 400], [20, 0, -400], [9, 5, 30], [1.4, 3.3, 0]]) {
    for (const seconds of [1 / 120, 1 / 60, 1 / 20]) {
      let [depth, speed, time] = [from, thrown, 0];
      while (Math.abs(to - depth) > 0.01 && time < 3) {
        speed = pace(to - depth, speed, seconds);
        depth += speed * seconds;
        time += seconds;
        assert.ok((to - depth) * (to - from) >= 0, `thrown from ${from} it runs past ${to}`);
      }
      assert.ok(time < 3, `from ${from} it does not arrive at ${to}`);
    }
  }
});

test("the nearest date is the bright one", () => {
  const { events } = layers[0];
  assert.equal(nearest(events, 0), events[0]);
  events.forEach((event) => assert.equal(nearest(events, event.top), event));
  // The first and second of May lie inside the month in which five people tested Velator.
  const may = layers[3].events;
  assert.equal(nearest(may, reach("2026-05-02", ground).top), may[2]);
  assert.equal(nearest(may, reach("2026-05-20", ground).top), may[1]);
  assert.equal(nearest([], 3), null);
});

test("the picture is cut at the depths of the log", () => {
  for (const [name, view] of Object.entries(pictures)) {
    const down = view.size[1] - view.air;
    assert.ok(Math.abs(view.size[1] / view.metre - 28.8) < 0.03, `${name} has another height than the styles say`);
    assert.ok(down / view.metre > view.tool.end, `${name} ends above the foot of the hole`);
    assert.ok(view.tool.end > rock + view.tool.rock, `${name} has no room for the sampler in the rock`);
    for (const light of ["day", "night"]) {
      for (const part of ["", "-half", "-shut", "-tool", "-skin", "-rake"]) {
        const file = part === "-half" ? `${name}-${light}-half` : `${name}${part}-${light}`;
        assert.ok(existsSync(new URL(`../_landing/assets/ground/${file}.webp`, import.meta.url)), file);
      }
    }
  }
});

test("the still pictures have the shape of the cut", () => {
  for (const [name, width] of [["wide", 1920], ["tall", 860]]) {
    const { size } = pictures[name];
    for (const light of ["day", "night"]) {
      const file = readFileSync(new URL(`../_landing/assets/ground/still-${name}-${light}.webp`, import.meta.url));
      assert.equal(file.toString("latin1", 12, 16), "VP8X", `still-${name}-${light} has no clear sky`);
      assert.equal(file.readUIntLE(24, 3) + 1, width);
      assert.ok(Math.abs((file.readUIntLE(27, 3) + 1) / width - size[1] / size[0]) < 0.004, `still-${name}-${light} has another shape`);
    }
  }
  assert.match(page, /still-wide-day\.webp" width="1920" height="1907"/);
});

test("the styles and the pictures agree where the hole and the leg are", () => {
  const styles = readFileSync(new URL("../_landing/styles/ground.css", import.meta.url), "utf8");
  const said = (name) => [...styles.matchAll(new RegExp(`--${name}: ([\\d.]+);`, "g"))].map(([, value]) => Number(value));
  ["wide", "tall"].forEach((name, i) => {
    const { size, metre, left, hole, leg } = pictures[name];
    for (const [part, at] of [["span", size[0]], ["hole", hole], ["leg", leg]]) {
      assert.ok(Math.abs(said(part)[i] - (at - left) / metre) < 0.05, `${part} in the ${name} picture`);
    }
  });
});

test("the script finds everything that it looks for in the section", () => {
  for (const [, name] of script.matchAll(/section\.querySelector(?:All)?\("([^"]+)"\)/g)) {
    const word = name.match(/[\w-]+/g).find((part) => part !== "heading");
    assert.ok(page.includes(word), name);
  }
});

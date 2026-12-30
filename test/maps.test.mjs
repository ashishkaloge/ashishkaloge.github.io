import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { section } from "./section.mjs";

const require = createRequire(import.meta.url);
const { posters, themes } = require("../_landing/js/data/maps.js");
const { askFor } = require("../_landing/js/figures/own.js");
const { TALL, between, contain, distance, lineFor, metresPerPixel, position, projection, roundAbove, roundBelow, zoomAt } = require("../_landing/js/figures/maps.js");

const EARTH_KM = 6378.137;
const DEGREES = 180 / Math.PI;
const near = (value, wanted, by, message = "") => assert.ok(Math.abs(value - wanted) <= by, `${message} ${value} is not near ${wanted}`);
const [paris] = posters;

test("every poster is true to scale at its centre", () => {
  for (const poster of posters) {
    const { city, lat, lon, spec } = poster;
    const { place } = projection(poster);
    const centre = place(lat, lon);
    near(centre.x, 0.5, 1e-9, city);
    near(centre.y, TALL / 2, 1e-9, city);
    // The poster is two radii wide, so one kilometre is this part of it.
    const kilometre = 1 / (2 * spec.radiusKm);
    const north = place(lat + DEGREES / EARTH_KM, lon);
    const east = place(lat, lon + DEGREES / (EARTH_KM * Math.cos(lat / DEGREES)));
    near(centre.y - north.y, kilometre, kilometre * 0.001, `${city} north`);
    near(east.x - centre.x, kilometre, kilometre * 0.001, `${city} east`);
  }
});

test("a point on the poster and its place on the ground lead back to each other", () => {
  for (const poster of posters) {
    const { ground, place } = projection(poster);
    for (const [x, y] of [[0, 0], [1, 0], [0.31, 0.84], [1, TALL]]) {
      const { lat, lon } = ground(x, y);
      const point = place(lat, lon);
      near(point.x, x, 1e-9, poster.city);
      near(point.y, y, 1e-9, poster.city);
    }
  }
});

test("zooming keeps the place under the pointer", () => {
  const view = { x: 0.5, y: TALL / 2, width: 600 };
  const closer = zoomAt(view, 1800, 120, -75);
  near(closer.x + 120 / 1800, view.x + 120 / 600, 1e-12);
  near(closer.y - 75 / 1800, view.y - 75 / 600, 1e-12);
});

test("a move from one view to another starts and ends at the two views", () => {
  const from = { x: 0.5, y: 0.6, width: 500 };
  const to = { x: 0.2, y: 0.9, width: 2000 };
  for (const [t, view] of [[0, from], [1, to]]) {
    const now = between(from, to, t);
    for (const key of ["x", "y", "width"]) near(now[key], view[key], 1e-9, key);
  }
  near(between(from, to, 0.5).width, 1000, 1e-9);
});

test("the view stays on the poster", () => {
  const box = { width: 800, height: 600 };
  // A poster that fits into the free part is centred in it.
  assert.deepEqual(contain({ x: 3, y: -2, width: 400 }, box), { x: 0.5, y: TALL / 2, width: 400 });
  const close = contain({ x: 3, y: -2, width: 4000 }, box);
  near(close.x, 1 - 400 / 4000, 1e-12);
  near(close.y, 300 / 4000, 1e-12);
});

test("the line for a part of a city asks for that part", () => {
  assert.equal(lineFor(paris, { x: 0.5, y: TALL / 2 }, 1), JSON.stringify(paris.spec));
  assert.deepEqual(JSON.parse(lineFor(paris, { x: 0.5, y: TALL / 2 }, 4)), {
    kind: "poster", center: [2.3314, 48.8686], title: "Paris", subtitle: "France", theme: "noir", radiusKm: 1.3,
  });
});

test("the scale bar and the marks use round numbers", () => {
  assert.deepEqual([730, 199, 51, 5].map(roundBelow), [500, 100, 50, 5]);
  assert.deepEqual([730, 199, 51, 5].map(roundAbove), [1000, 200, 100, 5]);
  assert.deepEqual([500, 2000].map(distance), ["500 m", "2 km"]);
  assert.equal(metresPerPixel(paris, 1000), 10);
  assert.equal(position({ lat: 37.7692, lon: -122.4172 }), "37.7692° N 122.4172° W");
});

const plain = (html) => html.replace(/<[^>]*>/g, "");
const byId = (id) => posters.find((poster) => poster.id === id);
const town = section("index.html", "maps");
const wall = section("maps/index.html", "cities");
const own = section("maps/index.html", "own");

test("both pages show all ten posters on their own paper", () => {
  for (const html of [town, wall]) {
    const cards = [...html.matchAll(/<a class="maps-poster"[^>]*data-map="([^"]+)" style="--paper:(#\w+)"/g)];
    assert.deepEqual(cards.map(([, id]) => id).toSorted(), posters.map(({ id }) => id).toSorted());
    for (const [, id, paper] of cards) assert.equal(paper, themes[byId(id).spec.theme].paper, id);
    assert.ok(html.includes('<a href="https://www.openstreetmap.org/copyright">©&nbsp;OpenStreetMap contributors</a>'));
    assert.ok(html.includes("©&nbsp;OpenMapTiles"));
  }
});

test("the first poster of each page stands beside its own line", () => {
  assert.equal(plain(town.match(/<code[^>]*data-part="line"[^>]*>(.*?)<\/code>/)[1]), JSON.stringify(paris.spec));
  assert.equal(town.match(/data-part="count">([^<]+)</)[1], paris.streets.toLocaleString("en-US"));
  assert.equal(plain(wall.match(/<code[^>]*data-part="line"[^>]*>(.*?)<\/code>/)[1]), JSON.stringify(byId("mumbai").spec));
});

test("the ten names on the home page belong to the ten posters", () => {
  const names = [...town.matchAll(/data-city="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(names.map(([, id]) => id), [...town.matchAll(/data-map="([^"]+)"/g)].map(([, id]) => id));
  for (const [, id, name] of names) assert.equal(name, byId(id).city);
});

test("every poster on the wall hangs at the same scale", () => {
  const widths = [...wall.matchAll(/<figure[^>]*style="--across:([\d.]+)"[^>]*>\s*<a[^>]*data-map="([^"]+)"/g)];
  assert.equal(widths.length, posters.length);
  for (const [, across, id] of widths) near(Number(across), 2 * byId(id).spec.radiusKm, 1e-9, id);
});

test("each style in the frame is the style of its poster", () => {
  const styles = [...own.matchAll(/value="([^"]+)" data-map="([^"]+)" data-city="([^"]+)"/g)];
  assert.equal(styles.length, 7);
  for (const [, style, id, city] of styles) assert.deepEqual([style, city], [byId(id).spec.theme, byId(id).city]);
});

test("the sentence for the agent holds the place and the style", () => {
  const say = (place, style) => askFor(place, style).map(([text]) => text).join("");
  assert.equal(say("  Pune,   India ", "noir"), "Make a street map poster of Pune, India in the noir style.");
  assert.equal(say("", "blueprint"), own.match(/data-copy="(Make [^"]+)"/)[1]);
  assert.equal(plain(own.match(/data-part="ask">(.*?)<\/code>/)[1]), say("", "blueprint"));
});

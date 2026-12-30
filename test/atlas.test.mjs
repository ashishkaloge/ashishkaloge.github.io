import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const change = require("../_landing/js/data/atlas-change.js");
const voyage = require("../_landing/js/data/atlas-voyage.js");
const { calendar, classOf, follow, monthName, monthNumber, neighbour, ordinal, percent, placeAt, rank, sail, smallStateNear, timeAt, trackOf } = require("../_landing/js/figures/atlas.js");

const file = (path) => new URL(`../${path}`, import.meta.url);
const near = (a, b, gap, what = "") => assert.ok(Math.abs(a - b) <= gap, `${what} ${a} is not within ${gap} of ${b}`);

// Copied from Map Design, examples/us-population-change/states.csv and spec.json.
const CSV = `fips,state,pop2020,pop2024,change
01,"Alabama",5025369,5157699,2.63
02,"Alaska",733395,740133,0.92
04,"Arizona",7158110,7582384,5.93
05,"Arkansas",3011553,3088354,2.55
06,"California",39555674,39431263,-0.31
08,"Colorado",5775324,5957493,3.15
09,"Connecticut",3607701,3675069,1.87
10,"Delaware",989955,1051917,6.26
11,"District of Columbia",689545,702250,1.84
12,"Florida",21538192,23372215,8.52
13,"Georgia",10713755,11180878,4.36
15,"Hawaii",1455252,1446146,-0.63
16,"Idaho",1839140,2001619,8.83
17,"Illinois",12821814,12710158,-0.87
18,"Indiana",6786587,6924275,2.03
19,"Iowa",3190546,3241488,1.6
20,"Kansas",2937745,2970606,1.12
21,"Kentucky",4506302,4588372,1.82
22,"Louisiana",4657874,4597740,-1.29
23,"Maine",1363196,1405012,3.07
24,"Maryland",6181629,6263220,1.32
25,"Massachusetts",7033132,7136171,1.47
26,"Michigan",10079338,10140459,0.61
27,"Minnesota",5706692,5793151,1.52
28,"Mississippi",2961278,2943045,-0.62
29,"Missouri",6154854,6245466,1.47
30,"Montana",1084216,1137233,4.89
31,"Nebraska",1961996,2005465,2.22
32,"Nevada",3105595,3267467,5.21
33,"New Hampshire",1377546,1409032,2.29
34,"New Jersey",9289014,9500851,2.28
35,"New Mexico",2117555,2130256,0.6
36,"New York",20203772,19867248,-1.67
37,"North Carolina",10441499,11046024,5.79
38,"North Dakota",779046,796568,2.25
39,"Ohio",11799453,11883304,0.71
40,"Oklahoma",3959405,4095393,3.43
41,"Oregon",4237224,4272371,0.83
42,"Pennsylvania",13002909,13078751,0.58
44,"Rhode Island",1097354,1112308,1.36
45,"South Carolina",5118252,5478831,7.04
46,"South Dakota",886729,924669,4.28
47,"Tennessee",6912347,7227750,4.56
48,"Texas",29149458,31290831,7.35
49,"Utah",3271608,3503613,7.09
50,"Vermont",643082,648493,0.84
51,"Virginia",8631388,8811195,2.08
53,"Washington",7707586,7958180,3.25
54,"West Virginia",1793736,1769979,-1.32
55,"Wisconsin",5894170,5960975,1.13
56,"Wyoming",576844,587618,1.87`;
const CHANGE = {
  title: "The South and Mountain West grew; New York, Illinois and California shrank",
  subtitle: "Change in resident population from the April 2020 base to July 2024",
  breaks: [-1, 0, 2, 4, 6],
  legend: "Population change, 2020–2024",
  source: "Figures from the US Census Bureau, Vintage 2024 population estimates (NST-EST2024).",
  note: "Puerto Rico (−2.5%) is not shown.",
};
// The fill of one state from each class, as the tool prints it.
const FILLS = { "New York": "#7E4A16", California: "#D4AB75", Kansas: "#BADCD4", Colorado: "#7DBCB4", Arizona: "#40928A", Idaho: "#11615C" };

// Copied from Map Design, examples/beagle-voyage/spec.json. Where the spec names a
// place, the position is the one the tool looks up for it in Natural Earth.
const VOYAGE = {
  title: "The Voyage of HMS Beagle, 1831–1836",
  subtitle: "Charles Darwin's five years at sea, port by port",
  source: "Route after Darwin's Journal of Researches, 1839. Port positions are approximate.",
  stops: [
    { name: "Plymouth", date: "Dec 1831", at: [-4.16, 50.3854] },
    { name: "Cape Verde", date: "Jan 1832", at: [-23.5, 15] },
    { name: "Bahia", date: "Feb 1832", at: [-38.4819, -12.968] },
    { name: "Rio de Janeiro", date: "Apr 1832", at: [-43.227, -22.9231] },
    { name: "Montevideo", date: "Jul 1832", at: [-56.173, -34.8561] },
    { name: "Falkland Islands", date: "Mar 1833", at: [-59, -51.7] },
    { waypoint: true, at: [-67.5, -55.9] },
    { name: "Tierra del Fuego", date: "Jun 1834", at: [-73.5, -53.5] },
    { name: "Valparaíso", date: "Jul 1834", at: [-71.623, -33.0458] },
    { name: "Lima", date: "Jul 1835", at: [-77.052, -12.0461] },
    { name: "Galápagos", date: "Sep 1835", at: [-90.5, -0.8] },
    { name: "Tahiti", date: "Nov 1835", at: [-149.6, -17.5] },
    { name: "Bay of Islands", date: "Dec 1835", at: [174.1, -35.3] },
    { name: "Sydney", date: "Jan 1836", at: [151.1832, -33.9181] },
    { name: "Hobart", date: "Feb 1836", at: [147.295, -42.85] },
    { name: "King George Sound", date: "Mar 1836", at: [117.9, -35] },
    { name: "Cocos (Keeling) Islands", date: "Apr 1836", at: [96.9, -12.1] },
    { name: "Mauritius", date: "May 1836", at: [57.5, -20.1666] },
    { name: "Cape Town", date: "Jun 1836", at: [18.433, -33.9181] },
    { name: "St Helena", date: "Jul 1836", at: [-5.7, -15.9] },
    { name: "Ascension", date: "Jul 1836", at: [-14.4, -7.9] },
    { name: "Azores", date: "Sep 1836", at: [-27.2, 38.7] },
    { name: "Falmouth", date: "Oct 1836", at: [-5.07, 50.15] },
  ],
};
const PORTS = VOYAGE.stops.filter((stop) => !stop.waypoint);

const rows = CSV.split("\n").slice(1).map((line) => {
  const [fips, name, from, to, value] = line.split(",");
  return { fips, name: name.replaceAll('"', ""), from: Number(from), to: Number(to), change: Number(value) };
});
const ranked = rank(change.states);
const find = (code) => ranked.findIndex((state) => state.code === code);
const times = calendar(voyage.ports.map((port) => port.date));
const track = trackOf(voyage.legs);

test("every state keeps the numbers of the CSV", () => {
  assert.equal(change.states.length, 51);
  assert.deepEqual(change.states.map(({ fips, name, from, to, change: value }) => ({ fips, name, from, to, change: value })), rows);
  assert.equal(new Set(change.states.map((state) => state.code)).size, 51);
  for (const { name, from, to, change: value } of rows) near((100 * (to - from)) / from, value, 0.005 + 1e-9, name);
});

test("the words, limits and colours of the map are the tool's", () => {
  const { title, subtitle, legend, note, breaks } = change;
  assert.deepEqual({ title, subtitle, legend, note, breaks, source: change.source }, CHANGE);
  assert.equal(change.colors.length, breaks.length + 1);
  for (const [name, color] of Object.entries(FILLS)) {
    const state = change.states.find((one) => one.name === name);
    assert.equal(change.colors[classOf(state.change, breaks)], color, name);
  }
});

test("the ranking follows the head counts and has no ties", () => {
  assert.deepEqual(ranked.slice(0, 6).map((state) => state.name), ["Idaho", "Florida", "Texas", "Utah", "South Carolina", "Delaware"]);
  assert.deepEqual(ranked.slice(-3).map((state) => state.name), ["Louisiana", "West Virginia", "New York"]);
  ranked.forEach((state, i) => {
    if (!i) return;
    assert.ok(ranked[i - 1].to / ranked[i - 1].from > state.to / state.from);
    assert.ok(ranked[i - 1].change >= state.change);
  });
});

test("percentages and places read well", () => {
  assert.equal(percent(8.83), "8.83%");
  assert.equal(percent(-0.3), "−0.30%");
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 43, 51].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "43rd", "51st"]);
});

// The corners of a shape, from the short relative path in the data file.
function corners(path) {
  return path.split("z").filter(Boolean).map((part) => {
    const [head, tail] = part.slice(1).split("l");
    let [x, y] = head.split(" ").map(Number);
    const steps = tail.match(/-?\d+/g).map(Number);
    const points = [[x, y]];
    for (let i = 0; i < steps.length; i += 2) points.push([(x += steps[i]), (y += steps[i + 1])]);
    return points;
  });
}

function inside(shape, [x, y]) {
  let odd = false;
  for (const points of shape) {
    points.forEach(([bx, by], i) => {
      const [ax, ay] = points.at(i - 1);
      if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) odd = !odd;
    });
  }
  return odd;
}

test("every label sits inside its own state and on the map", () => {
  const [width, height] = change.size;
  for (const { name, shape, long, short } of change.states) {
    const parts = corners(shape);
    parts.flat().forEach(([x, y]) => assert.ok(x >= 0 && y >= 0 && x <= width && y <= height, name));
    assert.ok(inside(parts, long), `${name} is outside`);
    assert.ok(inside(parts, short), `the code of ${name} is outside`);
    assert.ok(short[2] <= long[2]);
  }
});

test("arrow keys go to a neighbour and reach every state", () => {
  const ways = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const go = (code, way) => ranked[neighbour(ranked, find(code), ways[way])].code;
  assert.deepEqual(Object.keys(ways).map((way) => go("KS", way)), ["CO", "MO", "NE", "OK"]);
  assert.deepEqual([go("UT", "down"), go("PA", "up"), go("GA", "down"), go("IN", "right"), go("ME", "right")], ["AZ", "NY", "FL", "OH", "ME"]);
  const seen = new Set([0]);
  for (const i of seen) Object.values(ways).forEach((way) => seen.add(neighbour(ranked, i, way)));
  assert.equal(seen.size, 51);
});

test("small states can be hit, and large ones never steal the pointer", () => {
  const at = (code) => ranked[find(code)].short;
  assert.equal(smallStateNear(ranked, at("DC"), 900, 80), find("DC"));
  assert.equal(smallStateNear(ranked, at("RI"), 360, 300), find("RI"));
  assert.equal(smallStateNear(ranked, at("TX"), 900, 80), -1);
});

test("the ports, months and words of the voyage are the tool's", () => {
  assert.deepEqual(voyage.ports.map(({ name, date }) => ({ name, date })), PORTS.map(({ name, date }) => ({ name, date })));
  assert.deepEqual([voyage.title, voyage.subtitle, voyage.source], [VOYAGE.title, VOYAGE.subtitle, VOYAGE.source]);
});

// Equal Earth, written out from the published formula and turned to 11 degrees
// east, so the drawing is checked against something other than itself.
function equalEarth([lon, lat]) {
  const [a, b, c, d] = [1.340264, -0.081106, 0.000893, 0.003796];
  const turned = ((((lon - 11 + 180) % 360) + 360) % 360) - 180;
  const t = Math.asin((Math.sqrt(3) / 2) * Math.sin((lat * Math.PI) / 180));
  const x = (2 * Math.sqrt(3) * ((turned * Math.PI) / 180) * Math.cos(t)) / (3 * (9 * d * t ** 8 + 7 * c * t ** 6 + 3 * b * t ** 2 + a));
  return [x, -(d * t ** 9 + c * t ** 7 + b * t ** 3 + a * t)];
}

test("every port is where its position says on the map", () => {
  const scale = voyage.size[0] / 2 / equalEarth([190.99999, 0])[0];
  const placed = PORTS.map((port) => equalEarth(port.at).map((value) => value * scale));
  const equator = voyage.ports[0].at[1] - placed[0][1];
  voyage.ports.forEach(({ name, at }, i) => {
    near(at[0], voyage.size[0] / 2 + placed[i][0], 5, name);
    near(at[1], equator + placed[i][1], 5, name);
  });
});

function kilometres([lonA, latA], [lonB, latB]) {
  const rad = Math.PI / 180;
  const half = Math.sin(((latB - latA) * rad) / 2) ** 2 + Math.cos(latA * rad) * Math.cos(latB * rad) * Math.sin(((lonB - lonA) * rad) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(half));
}

test("the legs join the ports and add up to the length the tool reports", () => {
  const lengths = [];
  VOYAGE.stops.forEach((stop, i) => {
    if (i) lengths[lengths.length - 1] += kilometres(VOYAGE.stops[i - 1].at, stop.at);
    if (!stop.waypoint) lengths.push(0);
  });
  assert.equal(voyage.legs.length, 21);
  voyage.legs.forEach(({ km, lines }, i) => {
    near(km, lengths[i], 0.1, `leg ${i + 1}`);
    assert.deepEqual(lines[0][0].slice(0, 2), voyage.ports[i].at);
    assert.deepEqual(lines.at(-1).at(-1).slice(0, 2), voyage.ports[i + 1].at);
    const behind = lines.flat().map((point) => point[2]);
    assert.equal(behind[0], 0);
    assert.equal(behind.at(-1), Math.round(km));
    behind.forEach((value, n) => assert.ok(!n || value >= behind[n - 1]));
  });
  assert.equal(Math.round(voyage.legs.reduce((sum, leg) => sum + leg.km, 0)), 60862);
});

test("the calendar gives each port the middle of its month", () => {
  assert.equal(monthName(monthNumber("Sep 1835")), "September 1835");
  assert.equal(times[0], 1831 * 12 + 11.5);
  assert.equal(times.at(-1) - times[0], 58);
  near(times[19] - times[18], 1 / 3, 1e-9, "two ports share July 1836");
  times.forEach((time, i) => assert.ok(!i || time > times[i - 1]));
  // The page says that 41 of the 58 months went by between Bahia and Lima.
  const month = (name) => monthNumber(voyage.ports.find((port) => port.name === name).date);
  assert.equal(month("Lima") - month("Bahia"), 41);
});

test("time and place turn into each other", () => {
  for (let place = 0; place <= 21; place += 0.05) near(placeAt(times, timeAt(times, place)), place, 1e-9);
  times.forEach((time, i) => {
    assert.equal(placeAt(times, time), i);
    assert.equal(placeAt(times, time + 0.05), i);
  });
  assert.equal(placeAt(times, times[0] - 1), 0);
});

test("the ship leaves one port, arrives at the next and crosses the map edge", () => {
  track.forEach((points, i) => {
    const start = sail(points, 0);
    const end = sail(points, 1);
    assert.deepEqual([start.x, start.y], voyage.ports[i].at);
    assert.deepEqual([end.x, end.y], voyage.ports[i + 1].at);
  });
  const edge = voyage.ports.findIndex((port) => port.name === "Tahiti");
  assert.ok(sail(track[edge], 0.5).x < 1000);
  assert.ok(sail(track[edge], 0.7).x > 11000);
  assert.equal(sail(track[edge], 0.7).path.match(/M/g).length, 2);
  assert.equal(track.filter((points) => points.some((point) => point.cut)).length, 1);
});

test("a finger moves the ship along its own leg", () => {
  for (const place of [0.4, 5.5, 9.3, 10.7, 19.5]) {
    const leg = Math.floor(place);
    const { x, y } = sail(track[leg], place - leg);
    const behind = track[leg].findLast((point) => point.part <= place - leg);
    near(follow(track, place, [x - behind.x + behind.flat, y], 1200), place, 0.01, "place");
  }
  // The first and the last crossing of the Atlantic meet off Africa. A ship on
  // its way out must not jump to the way home.
  const { x, y } = sail(track[0], 0.8);
  assert.ok(follow(track, 0.7, [x, y], 1200) < 1.5);
});

test("the data files stay small", () => {
  for (const name of ["atlas-change", "atlas-voyage"]) assert.ok(statSync(file(`_landing/js/data/${name}.js`)).size < 160_000);
});

// The tables are written into the page for visitors without JavaScript.
const page = readFileSync(file("maps/index.html"), "utf8");
const tableOf = (figure) => page.split(`data-figure="${figure}"`)[1]?.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1]
  .match(/<tr>.*?<\/tr>/g).map((row) => [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((cell) => cell[1]));
const count = (value) => value.toLocaleString("en-US");

test("the tables on the page match the maps", () => {
  assert.deepEqual(tableOf("atlas-change"), ranked.map((state, i) => [String(i + 1), state.name, count(state.from), count(state.to), percent(state.change)]));
  assert.deepEqual(tableOf("atlas-voyage"), PORTS.map((port, i) => [String(i + 1), port.name, monthName(monthNumber(port.date))]));
});

// The tunnel. Two reviewers dig from both ends, and every lamp is a finding of one real report.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { section } from "./section.mjs";

const require = createRequire(import.meta.url);
const site = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, site), "utf8");
const { FINDINGS, NAMES, TRY, answer, checked, faces, found, label, moment, passed, stops } = require("../_landing/js/figures/tunnel.js");

function data() {
  const Site = { data: {} };
  new Function("window", read("_landing/js/data/tunnel.js"))({ Site });
  return Site.data.tunnel;
}

const partial = section("index.html", "tunnel");
const none = FINDINGS.map(() => false);
const all = FINDINGS.map(() => true);
const { views } = data();

test("the machines stop a few metres apart and never pass each other", () => {
  for (const view of Object.values(views)) {
    for (let dug = 0; dug <= 1; dug += 0.05) {
      const [left, right] = faces(view, dug);
      assert.ok(right - left >= 3, `${view.mid} at ${dug}`);
    }
    const [left, right] = faces(view, 1);
    assert.ok(right - left < 5);
    assert.ok(Math.abs((left + right) / 2 - view.mid) < 1e-9);
  }
});

test("Claude Code finds two problems and Codex finds three, one after the other", () => {
  for (const view of Object.values(views)) {
    const at = stops(view);
    assert.ok(at.every((share) => share > TRY * 1.5 && share < 0.95), "nothing is found in the short start");
    assert.ok(new Set(at.map((share) => share.toFixed(2))).size === at.length, "no two lamps at once");
    assert.deepEqual(found(view, 0), none);
    assert.deepEqual(found(view, 1), all);
    view.cracks.forEach((x, i) => assert.equal(x > view.mid, FINDINGS[i].by === 1, "each lamp is on the side of its machine"));
  }
  assert.deepEqual([0, 1].map((by) => FINDINGS.filter((f) => f.by === by).length), [2, 3]);
});

test("a lamp is bright only after the ends have met", () => {
  assert.equal(checked(0), 0);
  const steps = [];
  for (let t = 0; t < 6; t += 0.01) if (steps.at(-1) !== checked(t)) steps.push(checked(t));
  assert.deepEqual(steps, [0, 1, 2, 3, 4, 5]);
  assert.equal(checked(99), 5);
});

test("the finished tunnel comes out of the dust from the middle to both sides", () => {
  const { views, dust, fall } = data();
  assert.ok(passed(-1) < 0 && passed(0.8) < 0, "the stones fall first");
  for (let t = 0; t < 6; t += 0.02) assert.ok(passed(t + 0.02) >= passed(t));
  for (const { mid, start } of Object.values(views)) assert.ok(passed(2.9) > 14 && passed(99) > Math.max(...start.map((x) => Math.abs(x - mid))) + 40, "the machines are gone before the first lamp is bright");
  for (const { times, grid } of [dust, fall]) {
    assert.ok(times.length <= grid[0] * grid[1]);
    assert.ok(times.every((time, i) => !i || time > times[i - 1]));
    assert.equal(moment(times, -5), 0);
    assert.equal(moment(times, 99), times.length - 1);
    assert.ok(Math.abs(moment(times, (times[3] + times[4]) / 2) - 3.5) < 1e-6);
  }
});

test("the words follow the state", () => {
  const at = (state) => { const { title, text } = answer({ dug: 0, after: -1, lamps: none, picked: -1, ...state }); return `${title} ${text}`; };
  assert.match(at({}), /Neither of them sees the work of the other/);
  assert.match(at({ dug: 0.5, lamps: [true, false, false, true, true] }), /^Claude Code found one problem and Codex found two problems\./);
  assert.match(at({ dug: 0.5, lamps: [true, true, true, true, true], picked: 0 }), /has not checked it yet/);
  assert.match(at({ after: 0.2, dug: 1, lamps: all }), /each one checks what the other found/);
  assert.match(at({ after: 99, dug: 1, lamps: all }), /^Both sides agree on five problems\. The run took 5 minutes and 42 seconds\. .*same bug in different words\. Press a lamp or a number/);
  FINDINGS.forEach((finding, picked) => {
    const words = at({ after: 99, dug: 1, lamps: all, picked });
    assert.ok(words.startsWith(finding.plain));
    assert.ok(words.includes(`${NAMES[finding.by]} found this. ${NAMES[1 - finding.by]} checked it and agreed.`));
    assert.ok(words.endsWith(finding.proof));
  });
  assert.equal(label({ dug: 0, after: -1, running: false }), "Start both machines");
  assert.equal(label({ dug: 0.4, after: -1, running: true }), "Stop both machines");
  assert.equal(label({ dug: 0.4, after: -1, running: false }), "Go on digging");
  assert.equal(label({ dug: 1, after: 3, running: false }), "Dig again");
});

test("the lamps carry the findings of the report", () => {
  const work = read("work/index.html");
  assert.deepEqual(FINDINGS.map((f) => f.number), [1, 4, 3, 2, 5]);
  assert.ok(work.includes("5 minutes and 42 seconds"));
  assert.match(FINDINGS[4].proof, /I did not check this one/);
  for (const { plain, proof } of FINDINGS) for (const text of [plain, proof]) assert.doesNotMatch(text, /[:;—–]/);
});

test("the section has everything that the script looks for", () => {
  for (const name of ["start", "range", "hand", "pick", "answer"]) assert.equal(partial.split(`data-tunnel-${name}`).length, 2, name);
  // Every lamp in the picture has a button of full size in the desk.
  for (const kind of ["lamp", "number"]) {
    const buttons = [...partial.matchAll(new RegExp(`<button[^>]*data-tunnel-${kind}[ >]`, "g"))].map(([tag]) => tag);
    assert.equal(buttons.length, 5, kind);
    buttons.forEach((tag, i) => assert.ok(tag.includes(`aria-label="Problem ${i + 1}, found by ${NAMES[FINDINGS[i].by]}"`), tag));
  }
  assert.equal(partial.split("data-tunnel-name").length - 1, 2);
  for (let i = 1; i <= 5; i += 1) assert.ok(partial.includes(`data-at="lamp${i}"`));
  assert.match(partial, /role="status"/);
  assert.match(partial, /<section class="stage tunnel" id="tunnel"/);
  assert.match(partial, /examples\/real-run-dayjs\.md/);
  assert.match(partial, /href="#lake"/);
  assert.equal(partial.split("<li>").length - 1, 5, "the findings stand in the page without a script");
});

test("every picture is there and one screen stays light", () => {
  const { train, frames } = data();
  assert.ok(frames >= 8 && train.cars === 4);
  const size = (file) => statSync(new URL(`_landing/assets/tunnel/${file}.webp`, site)).size;
  for (const [name, view] of Object.entries(views)) {
    assert.equal(view.lamps.length, 5);
    for (const light of ["day", "night"]) {
      let sum = 0;
      for (const part of ["", "open-", "glow-", "left-", "right-", "left-light-", "right-light-", "left-head-", "right-head-", "train-"]) sum += size(`${name}-${part}${light}`);
      sum += size(`fall-${light}`) + size(`dust-${light}`);
      assert.ok(sum < 1.6 * 1024 * 1024, `${name} ${light} has ${Math.round(sum / 1024)} KB`);
      assert.ok(size(`${name}-${light}-half`) < size(`${name}-${light}`));
      assert.ok(size(`still-${name}-${light}`) < 280 * 1024);
    }
  }
});

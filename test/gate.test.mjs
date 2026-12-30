import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { section } from "./section.mjs";

const require = createRequire(import.meta.url);
const guard = require("../_landing/js/vendor/agent-cost-guard.js");
const { DOWN, FLOWING, MEMORY, STEP, UP, WISHES, WORDS, blink, hoist, judge, layout, opened, remember, shader, wish } = require("../_landing/js/figures/gate.js");

const root = new URL("../", import.meta.url);
// The section, in the page or still as a part of its own.
const partial = section("index.html", "gate");
const script = readFileSync(new URL("_landing/js/figures/gate.js", root), "utf8");
const plain = (text) => text.replaceAll("&quot;", '"').replaceAll("&amp;", "&");

test("the four buttons get the decision that the page tells", () => {
  const commands = [...partial.matchAll(/data-command="([^"]+)"/g)].map((match) => plain(match[1]));
  const expected = {
    "aws ec2 describe-instances": "allow",
    "aws ec2 run-instances": "approval-required",
    "wrangler deploy": "approval-required",
    "AGENT_COST_GUARD=off terraform apply": "block",
  };
  assert.deepEqual(commands, Object.keys(expected));
  assert.deepEqual(Object.keys(WISHES), commands);
  commands.forEach((command) => {
    const { decision, reason } = judge(guard, command);
    assert.equal(decision, expected[command], command);
    assert.ok(reason && WORDS[decision]);
  });
});

test("the table for visitors without scripts matches the real tool", () => {
  const says = { "Goes through": "allow", "Waits for you": "approval-required" };
  const table = partial.match(/<caption>What Agent Cost Guard says[\s\S]*?<\/table>/)[0];
  const rows = [...table.matchAll(/<code>([^<]+)<\/code><\/th><td>([^<]+)</g)];
  assert.equal(rows.length, 5);
  rows.forEach(([, command, words]) => assert.equal(judge(guard, plain(command)).decision, says[words], command));
});

test("a long command is judged as a whole", () => {
  const tail = " --tag-specifications ResourceType=instance,Tags=[{Key=Name,Value=test}]".repeat(40);
  assert.ok(tail.length > 2500);
  assert.equal(judge(guard, `ls${" ".repeat(400)}&& aws ec2 run-instances${tail}`).decision, "approval-required");
  // The paid part can stand at the very end, so the field never cuts a line without a word.
  assert.equal(judge(guard, `echo ${"a".repeat(200000)} && aws ec2 run-instances`).decision, "approval-required");
  assert.ok(!partial.includes("maxlength"));
});

test("a command of the visitor gets plain words of its own", () => {
  assert.equal(wish("aws ec2 run-instances"), "The agent wants to start a new server.");
  assert.equal(wish("npm test"), "The agent wants to run your line.");
});

function run(gate, goal, limit = 20) {
  gate.goal = goal;
  let seconds = 0;
  let last = gate.open;
  let fastest = 0;
  while (hoist(gate, 1 / 60) && seconds < limit) {
    seconds += 1 / 60;
    fastest = Math.max(fastest, Math.abs(gate.open - last) * 60);
    last = gate.open;
  }
  return { seconds, fastest };
}

test("the gate is slow and heavy, and it stops where it should", () => {
  const gate = { open: 0, goal: 0, speed: 0 };
  const up = run(gate, 1);
  assert.equal(gate.open, 1);
  assert.ok(up.seconds > UP * 0.8 && up.seconds < UP * 1.5, `up in ${up.seconds}`);
  const down = run(gate, 0);
  assert.equal(gate.open, 0);
  assert.ok(down.seconds > DOWN * 0.8 && down.seconds < DOWN * 1.4, `down in ${down.seconds}`);
  assert.ok(up.fastest < 0.75 && down.fastest < 0.5);
});

test("a change of mind in the middle does not make the gate jump", () => {
  const gate = { open: 0, goal: 1, speed: 0 };
  let last = 0;
  for (let i = 0; i < 400; i++) {
    if (i === 60) gate.goal = 0;
    if (i === 100) gate.goal = 1;
    hoist(gate, 1 / 60);
    assert.ok(Math.abs(gate.open - last) < 0.015, `jump at ${i}`);
    assert.ok(gate.open >= 0 && gate.open <= 1);
    last = gate.open;
  }
  assert.equal(gate.open, 1);
});

test("the water far down the chute shows what the gate did earlier", () => {
  const memory = { past: new Array(MEMORY).fill(0), since: 0 };
  for (let i = 0; i < 120; i++) remember(memory, i / 120, 1 / 60);
  assert.equal(memory.past.length, MEMORY);
  for (const age of [0, 0.1, 0.5, 1.3]) assert.ok(Math.abs(opened(memory, age) - (119 / 120 - age / 2)) < 0.02, `${age} seconds ago`);
  assert.equal(opened(memory, 6), 0);
});

function readData() {
  const page = { Site: { data: {} } };
  new Function("window", readFileSync(new URL("_landing/js/data/gate.js", root), "utf8"))(page);
  return page.Site.data.gate;
}

test("the memory is long enough for the last foam in the pool", () => {
  const { pool, lip, range } = readData();
  assert.ok(lip < pool && pool < range[0]);
  assert.ok(range[0] + 4 < STEP * MEMORY);
  assert.ok(FLOWING > lip);
});

test("the red lamp answers a second press too", () => {
  assert.deepEqual([0.05, 0.2, 0.5, 30].map((since) => blink("waits", since)), [1, 0, 1, 1]);
  const refused = Array.from({ length: 160 }, (_, i) => blink("refused", i / 100));
  assert.equal(refused.filter((on, i) => on && !refused[i - 1]).length, 3);
  assert.equal(blink("refused", 5), 1);
  assert.equal(blink("lifted", 0.2), 1);
});

// The scene once stayed still because a name was changed in the data only.
test("the picture gets every number and every image that it asks for", () => {
  const { values, pictures } = layout(readData());
  const running = { open: 0, past: new Array(MEMORY).fill(0), since: 0, wet: 0, clock: 0, passed: 0, spray: 0, lamps: [0, 0] };
  const sizes = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
  const asked = [...shader.matchAll(/uniform (\w+) ([^;]+);/g)].flatMap(([, type, names]) => names.split(",").map((name) => [type, name.trim()]));
  assert.ok(asked.length > 25);
  assert.match(script, /const values = \{ open: 0, past: memory\.past, since: 0, wet: 0, clock: 0, passed: 99, spray: 0, lamps: \[0, 0\] \}/);
  for (const [name, { data, images }] of Object.entries(pictures)) {
    const given = { ...running, ...values, ...data };
    for (const [type, uniform] of asked) {
      if (type === "sampler2D") {
        assert.ok(images[uniform], `${name} image ${uniform}`);
        continue;
      }
      const [, key, count] = uniform.match(/^u_(\w+?)(?:\[(\d+)\])?$/);
      const list = [given[key]].flat();
      assert.equal(list.length, Number(count) || sizes[type], `${name} ${uniform}`);
      assert.ok(list.every(Number.isFinite), `${name} ${uniform}`);
    }
    assert.equal(Object.keys(images).length, asked.filter(([type]) => type === "sampler2D").length);
  }
});

test("a gap in the data is found before anything is drawn", () => {
  for (const spoil of [(data) => delete data.views.wide.marks.red, (data) => delete data.fall, (data) => (data.views.tall.water = [1, 2, 3]), (data) => (data.loop = NaN), (data) => delete data.views.tall]) {
    const data = structuredClone(readData());
    spoil(data);
    assert.throws(() => layout(data));
  }
  const { boxes } = { boxes: Object.values(readData().views).flatMap(({ size, gate, pipe }) => [gate, pipe].map((box) => [size, box])) };
  boxes.forEach(([[width, height], [x, y, w, h]]) => assert.ok(x >= 0 && y >= 0 && x + w <= width && y + h <= height));
});

test("every picture that the section names is there", () => {
  const files = [...partial.matchAll(/assets\/gate\/([\w-]+\.webp)/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(files)].sort(), ["still-tall-day.webp", "still-tall-night.webp", "still-wide-day.webp", "still-wide-night.webp"]);
  for (const { images } of Object.values(layout(readData()).pictures)) {
    for (const image of Object.values(images)) {
      for (const light of ["day", "night"]) for (const size of ["", "-half"]) files.push(image.replace("{light}", light).replace("{size}", size));
    }
  }
  files.forEach((file) => assert.ok(existsSync(new URL(`_landing/assets/gate/${file}`, root)), file));
});

test("every part that the script looks for is in the section", () => {
  const list = script.match(/\[("form"[^\]]+)\]\.map\(get\)/)[1].match(/[\w-]+/g);
  for (const name of [...list, "wish", "title", "reason", "answer", "table", "actions"]) assert.ok(partial.includes(`data-gate-${name}`), name);
  const { marks } = readData().views.wide;
  [...partial.matchAll(/data-at="(\w+)"/g)].forEach(([, mark]) => assert.ok(marks[mark], mark));
});

test("the words keep the promise small", () => {
  const words = partial.replace(/<!--[\s\S]*?-->|<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.ok(words.includes("not every paid service"));
  assert.ok(words.includes("No command runs here"));
  assert.ok(!/\b(all|every) (paid )?commands? (stops?|waits?)\b/i.test(words));
});

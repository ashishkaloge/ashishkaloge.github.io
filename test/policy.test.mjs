import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const policy = require("../_landing/js/data/policy.js");
const { reading } = require("../_landing/js/figures/policy.js");

// The files of the sample project that the Agent Policy Map answers were captured in.
const FILES = {
  "AGENTS.md": "# Site survey app\n\nUse pnpm for every package command.\nKeep level readings in metres.\n",
  "CLAUDE.md": "# Review notes\n\nAdd a unit test for every change in the contour code.\n",
  "src/AGENTS.md": "# Map drawing\n\nUse npm for scripts in this folder.\n",
  ".cursor/rules/typescript.mdc": "---\ndescription: TypeScript rules for the map code\nglobs: \"src/**/*.ts\"\n---\n\nPrefer named exports.\n",
  ".github/instructions/py.instructions.md": "---\napplyTo: \"scripts/**/*.py\"\n---\n\nRead level books with the csv module.\n",
};
const AGENTS = ["codex", "claude", "cursor", "copilot"];
const rulesIn = (text) => text.replace(/^---\n[\s\S]*?\n---\n/, "").split("\n").filter((line) => line && !line.startsWith("#"));
const told = (stage, agent) => Object.keys(FILES)
  .filter((path) => reading(policy, stage, agent, path).state === "active")
  .flatMap((path) => rulesIn(FILES[path]));

test("the same project gives four agents four different sets of rules", () => {
  const sets = AGENTS.map((agent) => told("before", agent));
  assert.equal(new Set(sets.map(String)).size, 4);
  assert.deepEqual(sets.map((rules) => rules.length), [2, 1, 4, 4]);
  const both = AGENTS.filter((agent) => /\bpnpm\b[\s\S]*\bnpm\b/.test(told("before", agent).join("\n")));
  assert.deepEqual(both, ["cursor", "copilot"]);
});

test("one added line changes one square", () => {
  const changed = AGENTS.flatMap((agent) => Object.keys(FILES)
    .filter((path) => reading(policy, "before", agent, path).state !== reading(policy, "after", agent, path).state)
    .map((path) => `${agent} ${path}`));
  assert.deepEqual(changed, ["claude AGENTS.md"]);
  assert.equal(told("after", "claude").length, 3);
  const joined = (stage) => AGENTS.filter((agent) => reading(policy, stage, agent, "AGENTS.md").imported);
  assert.deepEqual([joined("before"), joined("after")], [[], ["claude", "copilot"]]);
});

const plain = (html) => html.replace(/<[^>]*>/g, "")
  .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");

test("the policy figure on the page says what the tool says", () => {
  const page = readFileSync(new URL("../work/index.html", import.meta.url), "utf8");
  const [html] = page.match(/<figure[^>]*data-figure="policy"[\s\S]*?<\/figure>/);
  const says = Object.fromEntries([...html.matchAll(/<li data-state="(\w+)">(.*?)<\/li>/g)].map(([, state, words]) => [state, plain(words).trim()]));
  const rows = [...html.matchAll(/<tr role="row">\s*<th role="rowheader" scope="row"><code>[\s\S]*?<\/tr>/g)].map(([row]) => row);
  const paths = rows.map((row) => row.match(/data-row="([^"]+)"/)[1]);
  assert.deepEqual(paths.toSorted(), Object.keys(FILES).toSorted());
  rows.forEach((row, i) => {
    assert.equal(plain(row.match(/<code>(.*?)<\/code>/)[1]), paths[i]);
    assert.deepEqual([...row.matchAll(/<p>(.*?)<\/p>/g)].map(([, rule]) => plain(rule)), rulesIn(FILES[paths[i]]), paths[i]);
    const cells = [...row.matchAll(/data-agent="(\w+)" data-state="(\w+)">(.*?)<\/td>/g)];
    assert.deepEqual(cells.map(([, agent]) => agent), AGENTS);
    for (const [, agent, state, words] of cells) {
      assert.equal(state, reading(policy, "before", agent, paths[i]).state, `${agent} ${paths[i]}`);
      assert.equal(plain(words), says[state]);
    }
  });
  const sentences = [...html.matchAll(/<li data-agent="(\w+)"(?: data-stage="(\w+)")?><strong>.* is told (\d)&nbsp;of&nbsp;(\d) rules\./g)];
  assert.equal(sentences.length, 5);
  for (const [, agent, only, count, all] of sentences) {
    assert.equal(Number(all), Object.values(FILES).flatMap(rulesIn).length);
    for (const stage of only ? [only] : ["before", "after"]) assert.equal(told(stage, agent).length, Number(count), `${agent} ${stage}`);
  }
});

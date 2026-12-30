import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const { verdict } = createRequire(import.meta.url)("../_landing/js/figures/register.js");
const page = readFileSync(new URL("../work/index.html", import.meta.url), "utf8");
const [form] = page.match(/<form[^>]* data-blockers[^>]*>[\s\S]*?<\/form>/);

test("the launch checklist has an answer for every number of ticks", () => {
  const boxes = form.match(/type="checkbox"/g).length;
  const answers = Array.from({ length: boxes + 1 }, (_, count) => verdict(count));
  assert.equal(new Set(answers).size, boxes + 1);
  assert.ok(answers.every((answer) => !answer.includes("undefined")), answers.join("\n"));
  assert.equal(answers[0], "None of these is true. Now do the rest of the checklist.");
  assert.equal(answers[1], "Do not launch. One of these is true.");
  assert.equal(answers.at(-1), "Do not launch. Eight of these are true.");
});

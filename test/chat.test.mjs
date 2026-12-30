import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const { STEPS } = createRequire(import.meta.url)("../_landing/js/figures/chat.js");
const clip = (light) => readFileSync(new URL(`../_landing/assets/work/velator-chat-${light}.mp4`, import.meta.url));

// The length of a clip in seconds, from the header of the file.
function length(light) {
  const file = clip(light);
  const at = file.indexOf("mvhd") + 4;
  return file.readUInt32BE(at + 16) / file.readUInt32BE(at + 12);
}

test("both clips of the chat are equally long, so a new theme goes on at the same moment", () => {
  assert.ok(length("day") > 20);
  assert.equal(length("day"), length("night"));
});

test("each step of the demo begins inside the clip and after the one before it", () => {
  const starts = STEPS.map(([, second]) => second);
  assert.deepEqual(STEPS.map(([name]) => name), ["Describe", "Build", "Approve"]);
  assert.deepEqual(starts, [...starts].sort((a, b) => a - b));
  assert.ok(starts.at(-1) < length("day") - 5);
});

test("the clips start before they are loaded in full", () => {
  for (const light of ["day", "night"]) assert.ok(clip(light).indexOf("moov") < clip(light).indexOf("mdat"), light);
});

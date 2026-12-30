import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PAGES, header, prefix } from "../scripts/site-shell.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(join(root, file), "utf8");

test("every page marks itself in the menu", () => {
  for (const page of PAGES) {
    const marked = [...header(page).matchAll(/<a [^>]*aria-current="page"[^>]*>([^<]*)/g)];
    assert.equal(marked.length, 1, page.file);
    // On the home page the mark is the sign with the name, which is a drawing first.
    assert.equal(marked[0][1], page.path === "/" ? "" : page.name);
  }
});

test("links from a page are relative to its folder", () => {
  assert.equal(prefix(PAGES[0]), "./");
  assert.equal(prefix(PAGES[1]), "../");
  assert.equal(prefix({ file: "404.html" }), "/");
});

test("every figure on a page has its script and its styles", () => {
  for (const page of PAGES) {
    const html = read(page.file);
    const figures = new Set([...html.matchAll(/data-figure="([\w-]+)"/g)].map((match) => match[1]));
    const code = page.scripts.map((name) => read(`_landing/js/${name}.js`)).join("\n");
    for (const name of figures) assert.match(code, new RegExp(`figure\\(\\s*"${name}"`), `${page.file} has no script for ${name}`);
    page.styles.forEach((name) => assert.ok(existsSync(join(root, `_landing/styles/${name}.css`)), name));
  }
});

test("each address of the old site leads to a page here", () => {
  const folders = ["", ...readdirSync(join(root, "ashishkaloge"), { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => `${item.name}/`)];
  assert.equal(folders.length, 9);
  for (const folder of folders) {
    const html = read(`ashishkaloge/${folder}index.html`);
    const [, path, id] = html.match(/url=\/([^"#]*)(?:#([^"]+))?"/);
    const target = read(`${path}index.html`);
    if (id) assert.ok(target.includes(`id="${id}"`), `${folder} points to ${id}`);
  }
});

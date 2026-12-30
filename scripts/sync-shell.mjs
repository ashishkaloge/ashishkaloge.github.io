#!/usr/bin/env node
// Write the shared head, header and footer into every page, stamp local files
// with a content version so browsers never mix old and new files, and refresh
// the sitemap. `--check` only reports pages that are out of date.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { NOT_FOUND, PAGES, SITE, footer, head, header } from "./site-shell.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const versions = new Map();
const stale = [];

function version(file) {
  if (!versions.has(file)) {
    const hash = createHash("sha256").update(readFileSync(join(root, file))).digest("hex");
    versions.set(file, hash.slice(0, 10));
  }
  return versions.get(file);
}

function fill(html, name, content, file) {
  const pattern = new RegExp(`(<!-- ${name} -->)[\\s\\S]*?(<!-- /${name} -->)`);
  if (!pattern.test(html)) throw new Error(`${file} has no ${name} marker`);
  return html.replace(pattern, (_, open, close) => `${open}\n${content}\n${close}`);
}

function stamp(html, file) {
  return html.replace(/((?:src|href)=")([^"?#:]+\.(?:css|js|svg|ico|png))(?:\?v=[0-9a-f]+)?"/g, (whole, lead, link) => {
    const target = link.startsWith("/") ? link.slice(1) : normalize(join(dirname(file), link));
    return existsSync(join(root, target)) ? `${lead}${link}?v=${version(target)}"` : whole;
  });
}

function save(file, next) {
  const path = join(root, file);
  const before = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (before === next) return;
  if (check) stale.push(file);
  else writeFileSync(path, next);
}

for (const page of [...PAGES, NOT_FOUND]) {
  let html = readFileSync(join(root, page.file), "utf8");
  html = fill(html, "head", head(page), page.file);
  html = fill(html, "header", header(page), page.file);
  html = fill(html, "footer", footer(page), page.file);
  save(page.file, stamp(html, page.file));
}

const urls = PAGES.map((page) => `  <url><loc>${SITE}${page.path}</loc></url>`).join("\n");
save("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);

if (stale.length) {
  console.error(`Out of date: ${stale.join(", ")}. Run node scripts/sync-shell.mjs`);
  process.exit(1);
}
console.log(check ? "Shared parts are up to date" : "Shared parts written");

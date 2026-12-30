#!/usr/bin/env node
// Checks every page before it is published. It finds broken links, missing
// metadata, files from other servers, private addresses and heavy images.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { EMAIL, NOT_FOUND, PAGES, SITE } from "./site-shell.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const fail = (file, message) => failures.push(`${file}: ${message}`);

function walk(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((item) => {
    if ([".git", "node_modules"].includes(item.name)) return [];
    const path = join(folder, item.name);
    return item.isDirectory() ? walk(path) : [relative(root, path)];
  });
}

const files = walk(root).filter((file) => !file.endsWith(".DS_Store"));
const read = (file) => readFileSync(join(root, file), "utf8");

for (const file of ["index.html", "404.html", ".nojekyll", "robots.txt", "sitemap.xml", "LICENSE", "README.md", "_landing/assets/social-card.jpg"]) {
  if (!files.includes(file)) fail(file, "is missing");
}

for (const file of files.filter((name) => /\.m?js$/.test(name))) {
  try {
    execFileSync(process.execPath, ["--check", join(root, file)], { stdio: "pipe" });
  } catch {
    fail(file, "has a syntax error");
  }
}

const forbidden = [/(^|\/)\.env/, /\.(?:pem|key|p12|pfx|age|sqlite|db|log|map)$/i, /(^|\/)(?:AGENTS|CLAUDE)\.md$/, /private/i];
files.filter((file) => forbidden.some((pattern) => pattern.test(file))).forEach((file) => fail(file, "does not belong in a public site"));

// Pages at the old address only send visitors on, so they have no shell.
const redirects = files.filter((file) => file.startsWith("ashishkaloge/") && file.endsWith(".html"));
const pages = [...PAGES, NOT_FOUND];
const known = new Set([...pages.map((page) => page.file), ...redirects]);
files.filter((file) => file.endsWith(".html") && !known.has(file)).forEach((file) => fail(file, "is not listed in site-shell.mjs"));

const idsOf = new Map();
function ids(file) {
  if (!idsOf.has(file)) idsOf.set(file, [...read(file).matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
  return idsOf.get(file);
}

function checkLink(file, link) {
  if (/^(?:mailto:|data:)/.test(link)) return;
  if (/^https?:/.test(link)) {
    if (link.startsWith("http:")) fail(file, `${link} is not https`);
    if (!link.startsWith(`${SITE}/`)) return;
    link = link.slice(SITE.length);
  }
  const [path, hash] = link.replace(/\?[^#]*/, "").split("#");
  let target = path ? (path.startsWith("/") ? path.slice(1) : normalize(join(dirname(file), path))) : file;
  if (!target || target === "." || target.endsWith("/") || (existsSync(join(root, target)) && statSync(join(root, target)).isDirectory())) {
    target = normalize(join(target || ".", "index.html"));
  }
  if (!existsSync(join(root, target))) fail(file, `links to ${link}, which does not exist`);
  else if (hash && target.endsWith(".html") && !ids(target).includes(hash)) fail(file, `links to ${link}, but nothing has that id`);
}

for (const page of pages) {
  const { file } = page;
  if (!existsSync(join(root, file))) {
    fail(file, "is missing");
    continue;
  }
  const html = read(file);
  const needs = [
    [/<html lang="en">/, "a language"],
    [/<title>[^<]{10,70}<\/title>/, "a title of 10 to 70 letters"],
    [/<meta name="description" content="[^"]{50,170}">/, "a description of 50 to 170 letters"],
    [/<meta name="viewport"/, "a viewport"],
    [/<meta property="og:image" content="https:/, "a social image"],
    [/<a class="skip-link" href="#main">/, "a skip link"],
    [/<main id="main">/, "a main element"],
    page.hidden ? [/<meta name="robots" content="noindex">/, "noindex"] : [new RegExp(`<link rel="canonical" href="${SITE}${page.path}">`), "its canonical address"],
  ];
  needs.filter(([pattern]) => !pattern.test(html)).forEach(([, name]) => fail(file, `has no ${name}`));

  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) fail(file, "must have one h1");
  if (/\[\[|TODO|lorem ipsum/i.test(html)) fail(file, "has unfinished text");

  const seen = new Set();
  ids(file).forEach((id) => (seen.has(id) ? fail(file, `repeats the id ${id}`) : seen.add(id)));
  for (const [, names] of html.matchAll(/\s(?:aria-labelledby|aria-describedby|aria-controls|for)="([^"]+)"/g)) {
    names.split(/\s+/).filter((id) => !seen.has(id)).forEach((id) => fail(file, `points to the id ${id}, which is missing`));
  }

  for (const [tag] of html.matchAll(/<img\s[^>]*>/g)) {
    if (!/\salt="/.test(tag)) fail(file, `an image has no alt text ${tag.slice(0, 90)}`);
    if (!/\swidth="\d+"/.test(tag) || !/\sheight="\d+"/.test(tag)) fail(file, `an image has no size ${tag.slice(0, 90)}`);
  }

  // Nothing loads from another server, so nobody else learns about a visit.
  for (const [tag] of html.matchAll(/<(?:script|img|iframe|source|video|audio|embed|object)\s[^>]*>|<link\s[^>]*rel="(?:stylesheet|preload|icon)"[^>]*>/g)) {
    if (/(?:src|href|srcset|data)="(?:https?:)?\/\//.test(tag)) fail(file, `loads a file from another server ${tag.slice(0, 90)}`);
  }

  for (const [, link] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) checkLink(file, link);
  for (const [, list] of html.matchAll(/\ssrcset="([^"]*)"/g)) list.split(",").forEach((item) => checkLink(file, item.trim().split(/\s+/)[0]));

  for (const [, clip] of html.matchAll(/\sdata-clip="([^"]*)"/g)) ["day", "night"].forEach((light) => checkLink(file, `${clip}-${light}.mp4`));

  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ");
  if (/[\u2013\u2014]/.test(text)) fail(file, "has a long dash in its text");
}

for (const file of redirects) {
  const html = read(file);
  const target = html.match(/http-equiv="refresh" content="0; url=([^"]+)"/)?.[1];
  if (!target) fail(file, "does not send the visitor on");
  else checkLink(file, target);
  if (!html.includes(`<a href="${target}">`)) fail(file, "has no link for a browser that ignores the refresh");
}

for (const file of files.filter((name) => /\.(?:html|js|mjs|css|md|txt|xml|svg|yml|json)$/.test(name))) {
  for (const [address] of read(file).matchAll(/[\w.+-]+@[\w-]+\.(?:com|me|ai|dev|in|org|net)\b/g)) {
    // Nobody can own an address at example.com, so the tests may use it.
    if (address !== EMAIL && !address.endsWith("@example.com")) fail(file, "has an email address that is not the public one");
  }
}

// The largest poster pictures are for the lens and the viewer. They load when a
// visitor looks closer, so no page may name them.
const isDetail = (file) => /^_landing\/assets\/maps\/[\w-]+-2400\.webp$/.test(file);
const limitFor = (file) => {
  if (isDetail(file)) return 1_600_000;
  return /\.(?:webp|avif|png|jpg|mp4)$/.test(file) ? 700_000 : 400_000;
};

for (const file of files) {
  const size = statSync(join(root, file)).size;
  if (size > limitFor(file)) fail(file, `is ${Math.round(size / 1000)} KB`);
}

for (const { file } of pages.filter((page) => existsSync(join(root, page.file)))) {
  if (/-2400\.webp/.test(read(file))) fail(file, "names a detail picture, which would load too early");
}

try {
  execFileSync(process.execPath, [join(root, "scripts/sync-shell.mjs"), "--check"], { stdio: "pipe" });
} catch (error) {
  fail("shared parts", String(error.stderr).trim());
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`${pages.length} pages and ${redirects.length} redirects are ready`);

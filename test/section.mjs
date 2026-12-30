// One section of a page, so that a test can compare its words with the scripts.
import { readFileSync } from "node:fs";

export function section(file, id) {
  const page = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const end = page.indexOf("</section>", page.indexOf(` id="${id}"`));
  const start = page.lastIndexOf("<section", end);
  const html = page.slice(start, end);
  if (!html.includes(` id="${id}"`)) throw new Error(`${file} has no section ${id}`);
  return html;
}

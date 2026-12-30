// The parts every page shares. sync-shell.mjs writes them into the HTML, so
// the menu, footer and metadata work without JavaScript and stay identical.

export const SITE = "https://ashishkaloge.github.io";
export const EMAIL = "ashishkaloge.dev@gmail.com";

export const PAGES = [
  {
    file: "index.html",
    path: "/",
    name: "Home",
    title: "Ashish Kaloge, civil engineer who builds software",
    description:
      "I am Ashish Kaloge, the sole founder of Velator. I graduated as a civil engineer and I make open source tools for people who code with AI agents.",
    styles: ["scene", "valley", "locks", "maps", "yard", "gate", "tunnel", "lake"],
    scripts: ["scene", "data/valley", "figures/valley", "data/locks", "figures/locks", "data/maps", "figures/maps", "data/yard", "figures/yard", "vendor/agent-cost-guard", "data/gate", "figures/gate", "data/tunnel", "figures/tunnel", "data/lake", "figures/lake"],
  },
  {
    file: "work/index.html",
    path: "/work/",
    name: "Work",
    title: "Work by Ashish Kaloge, with real output",
    description:
      "Velator, Map Design, Battle of Intelligence, Agent Cost Guard and eight more. Open a line to see what it does, or take Claude's place in a real match.",
    styles: ["scene", "work", "policy", "duel"],
    scripts: ["figures/chat", "data/policy", "figures/policy", "figures/register", "data/duel", "figures/duel"],
  },
  {
    file: "maps/index.html",
    path: "/maps/",
    name: "Maps",
    title: "City maps and data maps by Ashish Kaloge",
    description:
      "Ten city posters, each made from one line, and two data maps you can explore. All drawn by Map Design, my open source skill for Claude Code and Codex.",
    styles: ["scene", "maps", "atlas", "own"],
    scripts: ["data/maps", "figures/maps", "data/atlas-change", "data/atlas-voyage", "figures/atlas", "figures/own"],
  },
  {
    file: "about/index.html",
    path: "/about/",
    name: "About",
    title: "About Ashish Kaloge, a borehole log of his work",
    description:
      "Drag a sampler down a drill hole through my work, from today to my civil engineering degree. One month is one metre of depth.",
    styles: ["scene", "ground"],
    scripts: ["scene", "data/ground", "figures/ground"],
  },
  {
    file: "contact/index.html",
    path: "/contact/",
    name: "Contact",
    title: "Contact Ashish Kaloge",
    description: "A train waits before a gap in a bridge. Write your name, your topic and your message, and each one lifts a missing piece into place.",
    styles: ["scene", "bridge"],
    scripts: ["scene", "data/bridge", "figures/bridge"],
  },
];

// GitHub Pages serves 404.html at any depth, so its links start at the root.
export const NOT_FOUND = {
  file: "404.html",
  path: "/404.html",
  name: "Not found",
  title: "Page not found, Ashish Kaloge",
  description: "This page does not exist on ashishkaloge.github.io.",
  styles: ["scene"],
  scripts: [],
  hidden: true,
};

const NAV = PAGES.slice(1);

const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function prefix(page) {
  if (page.file === "404.html") return "/";
  return "../".repeat(page.file.split("/").length - 1) || "./";
}

export function head(page) {
  const base = prefix(page);
  const url = SITE + page.path;
  const card = `${SITE}/_landing/assets/social-card.jpg`;
  const styles = ["tokens", "reset", "primitives", "components", ...page.styles];
  const person = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: `${SITE}/`,
    mainEntity: {
      "@type": "Person",
      "@id": `${SITE}/#ashish`,
      name: "Ashish Kaloge",
      url: `${SITE}/`,
      jobTitle: "Founder of Velator",
      description: page.description,
      sameAs: ["https://github.com/ashishkaloge"],
      worksFor: { "@type": "Organization", name: "Velator", url: "https://velator.ai/" },
    },
  };

  return [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${escape(page.title)}</title>`,
    `<meta name="description" content="${escape(page.description)}">`,
    page.hidden
      ? `<meta name="robots" content="noindex">`
      : `<meta name="robots" content="index, follow, max-image-preview:large">\n<link rel="canonical" href="${url}">`,
    `<meta property="og:site_name" content="Ashish Kaloge">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escape(page.title)}">`,
    `<meta property="og:description" content="${escape(page.description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${card}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="A white train crosses a steel arch bridge by night, above a small lit town and a river. Ashish Kaloge. I build software. My degree is in civil engineering.">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)" data-scheme="dark">`,
    `<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" data-scheme="light">`,
    `<link rel="icon" href="${base}_landing/assets/favicon.ico" sizes="48x48">`,
    `<link rel="icon" href="${base}_landing/assets/favicon.svg" type="image/svg+xml">`,
    `<link rel="apple-touch-icon" href="${base}_landing/assets/apple-touch-icon.png">`,
    `<link rel="preload" href="${base}_landing/assets/fonts/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossorigin>`,
    `<link rel="preload" href="${base}_landing/assets/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>`,
    `<script src="${base}_landing/js/theme-init.js"></script>`,
    ...styles.map((name) => `<link rel="stylesheet" href="${base}_landing/styles/${name}.css">`),
    ...["kit", "site", ...page.scripts].map((name) => `<script src="${base}_landing/js/${name}.js" defer></script>`),
    ...(page.path === "/" ? [`<script type="application/ld+json">${JSON.stringify(person)}</script>`] : []),
  ].join("\n");
}

// A triangle with a dot marks a survey control station on a map.
const MARK = `<svg class="site-mark__sign" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2 21.5 20h-19z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="14.4" r="1.9" fill="currentColor"/></svg>`;

const THEME_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z" fill="currentColor"/></svg>`;

export function header(page) {
  const base = prefix(page);
  const links = NAV.map((item) => {
    const here = item.path === page.path ? ` aria-current="page"` : "";
    return `<a href="${base}${item.path.slice(1)}"${here}>${item.name}</a>`;
  }).join("");
  const home = page.path === "/" ? ` aria-current="page"` : "";

  return `<a class="skip-link" href="#main">Skip to the content</a>
<header class="site-header">
  <div class="container site-header__row">
    <a class="site-mark" href="${base}"${home}>${MARK}<span>Ashish Kaloge</span></a>
    <nav class="site-nav" aria-label="Main">${links}</nav>
    <button class="theme-toggle" type="button" data-theme-toggle hidden>${THEME_ICON}</button>
  </div>
</header>`;
}

export function footer() {
  return `<footer class="site-footer">
  <div class="container site-footer__row">
    <p class="site-footer__name">Ashish Kaloge <em>Civil engineer by degree.</em></p>
    <nav class="site-footer__links" aria-label="Elsewhere"><a href="mailto:${EMAIL}">${EMAIL}</a><a href="https://github.com/ashishkaloge">GitHub</a><a href="https://velator.ai/">Velator</a><a href="https://inclineltd.com/">Incline</a></nav>
    <button class="site-footer__motion" type="button" data-motion-toggle hidden>Stop the motion</button>
  </div>
</footer>`;
}

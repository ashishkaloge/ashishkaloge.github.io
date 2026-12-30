// City posters from Map Design. The town on the home page and the wall on the Maps
// page share one lens, which follows the mouse, and one full screen viewer.
(function () {
  "use strict";

  const EARTH_KM = 6378.137;
  const RAD = Math.PI / 180;

  // Every poster is three parts wide and four parts high. A place on a poster
  // is measured in poster widths from its top left corner, so the same numbers
  // fit the picture on the page, the lens and the viewer.
  const TALL = 4 / 3;
  const DETAIL_WIDTH = 2400;

  // The tool wants a radius above 0.3 km, so the viewer stops zooming before that.
  const LEAST_RADIUS = 0.35;

  const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
  const round = (value, digits) => Number(value.toFixed(digits));
  const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2));

  // The tool draws in a Mercator projection that is true to scale at the centre
  // of the poster, and radiusKm is half the width of the poster on the ground.
  function projection({ lat, lon, spec }) {
    const perRadian = (EARTH_KM * Math.cos(lat * RAD)) / (2 * spec.radiusKm);
    const middle = mercator(lat);
    return {
      perRadian,
      place: (atLat, atLon) => ({
        x: 0.5 + (atLon - lon) * RAD * perRadian,
        y: TALL / 2 - (mercator(atLat) - middle) * perRadian,
      }),
      ground: (x, y) => ({
        lat: (2 * Math.atan(Math.exp(middle + (TALL / 2 - y) / perRadian)) - Math.PI / 2) / RAD,
        lon: lon + (x - 0.5) / perRadian / RAD,
      }),
    };
  }

  const metresPerPixel = (poster, width) => (2000 * poster.spec.radiusKm) / width;

  // Round numbers in steps of 1, 2 and 5, for the scale bar and the marks.
  function roundBelow(limit) {
    const ten = 10 ** Math.floor(Math.log10(limit));
    return round([5, 2, 1].find((step) => step * ten <= limit) * ten, 6);
  }

  function roundAbove(limit) {
    const ten = 10 ** Math.floor(Math.log10(limit));
    return round([1, 2, 5, 10].find((step) => step * ten >= limit) * ten, 6);
  }

  const latitude = (lat, digits = 4) => `${Math.abs(lat).toFixed(digits)}° ${lat < 0 ? "S" : "N"}`;
  const longitude = (lon, digits = 4) => `${Math.abs(lon).toFixed(digits)}° ${lon < 0 ? "W" : "E"}`;
  const position = ({ lat, lon }) => `${latitude(lat)} ${longitude(lon)}`;
  const distance = (metres) => (metres >= 1000 ? `${metres / 1000} km` : `${metres} m`);

  // A view is the place in the middle of the stage and the width of the whole
  // poster on the screen. dx and dy are pixels from the middle, and the place
  // under them does not move.
  function zoomAt(view, width, dx = 0, dy = 0) {
    const shift = 1 / view.width - 1 / width;
    return { x: view.x + dx * shift, y: view.y + dy * shift, width };
  }

  // A view on the way from one to another. The zoom changes by equal factors
  // and turns around the one place that both views show at the same spot.
  function between(from, to, t) {
    const width = from.width * (to.width / from.width) ** t;
    const change = 1 / from.width - 1 / to.width;
    const way = Math.abs(change * from.width) < 1e-6 ? t : (1 / from.width - 1 / width) / change;
    return { x: from.x + (to.x - from.x) * way, y: from.y + (to.y - from.y) * way, width };
  }

  // Keep the poster over the free part of the stage, or centred if it is smaller.
  function contain(view, box) {
    const hold = (value, room, length) => {
      const half = room / 2 / view.width;
      return half * 2 >= length ? length / 2 : clamp(value, half, length - half);
    };
    return { x: hold(view.x, box.width, 1), y: hold(view.y, box.height, TALL), width: view.width };
  }

  // The line that would draw this part of the city as a poster of its own.
  // `zoom` is 1 when the whole poster is in view.
  function lineFor(poster, view, zoom) {
    const { spec } = poster;
    if (zoom < 1.01) return JSON.stringify(spec);
    const { lat, lon } = projection(poster).ground(view.x, view.y);
    const radius = spec.radiusKm / zoom;
    return JSON.stringify({
      kind: "poster",
      center: [round(lon, 4), round(lat, 4)],
      title: spec.title ?? spec.place,
      subtitle: spec.subtitle ?? poster.country,
      theme: spec.theme,
      radiusKm: round(radius, radius < 1 ? 2 : 1),
    });
  }

  // The names and values of a line. Each entry stays whole when a long line wraps.
  function entries(line) {
    return [...line.matchAll(/(\{?"[^"]+":)("[^"]*"|\[[^\]]*\]|[^,}]+)([,}])/g)]
      .map(([, name, value, end]) => ({ name, value, end }));
  }

  const lineNodes = (line) => entries(line).map(({ name, value, end }) =>
    Site.element("span", {}, name, Site.element("wbr"), Site.element("b", { text: value }), end));

  // ---- Pictures

  // A picture of this size stops the page for a moment when an <img> or an
  // ImageBitmap is drawn at a new size, and a canvas does not. A fetched file is
  // decoded beside the page. A page opened from its folder may not fetch, so
  // there an <img> does the decoding.
  async function load(url) {
    let source;
    if (location.protocol === "file:") {
      source = new Image();
      source.src = url;
      await source.decode();
    } else {
      source = await createImageBitmap(await (await fetch(url)).blob());
    }
    const sheet = Site.element("canvas", { width: source.width, height: source.height });
    sheet.getContext("2d").drawImage(source, 0, 0);
    source.close?.();
    return sheet;
  }

  // A detail picture takes about 30 MB of memory, so only the last few are kept.
  const KEPT = 4;
  const SETTLE = 150; // milliseconds before the lens asks for the detail file
  const pictures = new Map();
  const free = (sheet) => { if (sheet?.getContext) sheet.width = 0; };

  // The picture of a poster comes in two steps. The first is the one that is
  // already on the page, and the detail file takes its place when it arrives.
  function firstPicture({ image, detail }) {
    const entry = pictures.get(detail) ?? { picture: null };
    entry.first ??= load(image.currentSrc || image.src).catch(() => image).then((picture) => { entry.picture ??= picture; });
    pictures.delete(detail);
    pictures.set(detail, entry);
    if (pictures.size > KEPT) {
      const [oldest, { picture }] = pictures.entries().next().value;
      pictures.delete(oldest);
      free(picture);
    }
    return entry;
  }

  function detailPicture(card) {
    const entry = firstPicture(card);
    entry.sharp ??= load(card.detail).then((picture) => {
      free(entry.picture);
      entry.picture = picture;
    }).catch(() => {});
    return entry;
  }

  // What the lens and the viewer need to know about a poster on the page.
  const cards = new WeakMap();

  function cardOf(link) {
    if (!cards.has(link)) {
      const { posters, themes } = Site.data.maps;
      const poster = posters.find(({ id }) => id === link.dataset.map);
      cards.set(link, {
        link,
        poster,
        image: link.querySelector("img"),
        detail: link.href.replace("-1600.", "-2400."),
        projection: projection(poster),
        theme: themes[poster.spec.theme],
      });
    }
    return cards.get(link);
  }

  // ---- Lens

  function createLens() {
    const { element } = Site;
    const glass = element("canvas");
    const where = element("span");
    const marks = element("span");
    const node = element(
      "div",
      { class: "maps-lens", "aria-hidden": "true", hidden: true },
      glass,
      element("p", { class: "maps-lens-label data" }, where, marks),
    );
    const ctx = glass.getContext("2d");
    let card = null;
    let mouse = null;
    let settling = 0;
    let ground = Site.color("bg");
    Site.onTheme(() => { ground = Site.color("bg"); });
    document.body.append(node);

    function paint() {
      const { picture } = firstPicture(card);
      if (!picture) return;
      card.link.dataset.lens = "";
      node.hidden = false;
      const box = card.image.getBoundingClientRect();
      const x = (mouse.x - box.left) / box.width;
      const y = ((mouse.y - box.top) / box.height) * TALL;
      const dpr = window.devicePixelRatio || 1;
      const across = node.clientWidth;
      const size = Math.round(across * dpr);
      if (glass.width !== size) glass.width = glass.height = size;

      // One pixel of the detail picture is one pixel of the screen. Until it has
      // arrived, the picture from the page is enlarged by the same amount.
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(
        picture,
        Math.round(size / 2 - x * DETAIL_WIDTH),
        Math.round(size / 2 - y * DETAIL_WIDTH),
        DETAIL_WIDTH,
        DETAIL_WIDTH * TALL,
      );

      // A crosshair with marks at a round distance on the ground, like the one in
      // a surveyor's level.
      const metre = 1 / metresPerPixel(card.poster, DETAIL_WIDTH);
      const step = roundAbove((13 * dpr) / metre);
      const thick = Math.max(1, Math.round(dpr));
      const gap = Math.round(7 * dpr);
      const middle = Math.floor(size / 2) + (thick % 2) / 2;
      ctx.save();
      ctx.translate(middle, middle);
      ctx.fillStyle = card.theme.mark;
      for (let side = 0; side < 4; side += 1) {
        ctx.rotate(Math.PI / 2);
        ctx.fillRect(gap, -thick / 2, middle, thick);
        for (let mark = step; mark * metre < middle; mark += step) {
          const at = Math.round(mark * metre);
          if (at > gap) ctx.fillRect(at - thick / 2, -3 * dpr, thick, 6 * dpr);
        }
      }
      ctx.restore();

      where.textContent = position(card.projection.ground(x, y));
      marks.textContent = `One mark is ${distance(step)}`;
      node.toggleAttribute("data-above", mouse.y + across / 2 + 64 > window.innerHeight);
      const snap = (value) => Math.round(value * dpr) / dpr;
      node.style.transform = `translate(${snap(mouse.x - across / 2)}px, ${snap(mouse.y - across / 2)}px)`;
      // At the edge of the window the words move aside, so that they stay whole.
      const label = node.lastElementChild;
      const half = label.offsetWidth / 2 + 8;
      const wide = document.documentElement.clientWidth;
      label.style.left = `${Math.min(Math.max(mouse.x, half), wide - half) - mouse.x + across / 2}px`;
    }

    function hide() {
      if (!card) return;
      clearTimeout(settling);
      delete card.link.dataset.lens;
      card = null;
      node.hidden = true;
    }

    function show(link, x, y) {
      mouse = { x, y };
      if (card?.link !== link) {
        hide();
        card = cardOf(link);
        node.style.setProperty("--paper", card.theme.paper);
        node.style.setProperty("--ink", card.theme.ink);
        const update = () => { if (card?.link === link) paint(); };
        firstPicture(card).first.then(update);
        // A detail file is about a megabyte, so it has to wait until the mouse
        // stays on one poster.
        settling = setTimeout(() => detailPicture(card).sharp.then(update), SETTLE);
      }
      paint();
    }

    // The page can move under a mouse that stands still.
    document.addEventListener("scroll", () => {
      if (!card) return;
      const link = document.elementFromPoint(mouse.x, mouse.y)?.closest("[data-map]");
      if (link) show(link, mouse.x, mouse.y);
      else hide();
    }, { capture: true, passive: true });

    return { hide, show };
  }

  // ---- Viewer

  const button = (action, label, path) =>
    `<button class="maps-key" type="button" data-do="${action}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>`;
  const BACK = "M14.5 5.5L8 12l6.5 6.5";
  const NEXT = "M9.5 5.5L16 12l-6.5 6.5";

  // The words sit in a title block in the corner, as on any engineering drawing.
  const VIEWER = `
    <div class="maps-stage" tabindex="0" role="application" aria-describedby="maps-about"></div>
    <div class="maps-close">${button("close", "Close the map", "M5.5 5.5l13 13M18.5 5.5l-13 13")}</div>
    <div class="maps-sheet">
      <div class="maps-sheet-title">
        <h2 id="maps-city"></h2>
        ${button("back", "Previous city", BACK)}
        <span class="data" data-part="count"></span>
        ${button("next", "Next city", NEXT)}
      </div>
      <dl class="maps-sheet-facts">
        <div><dt>Street segments</dt><dd class="data" data-part="streets"></dd></div>
        <div><dt data-part="where"></dt><dd class="data" data-part="position"></dd></div>
      </dl>
      <div class="maps-sheet-scale">
        ${button("out", "Zoom out", "M5 12h14")}
        <div><span class="maps-bar" data-part="bar"></span><span class="data" data-part="length"></span></div>
        ${button("in", "Zoom in", "M5 12h14M12 5v14")}
      </div>
      <div class="maps-sheet-line">
        <span class="small" data-part="origin"></span>
        <button class="text-link small" type="button" data-part="copy">Copy</button>
        <code class="maps-line" data-part="line"></code>
      </div>
      <div class="maps-sheet-foot small">
        <p class="maps-credit" data-part="credit"></p>
        <p class="maps-help">Drag to move and scroll to zoom. The arrow keys, plus and minus work too.</p>
      </div>
    </div>
    <p class="visually-hidden" id="maps-about"></p>
    <p class="visually-hidden" aria-live="polite" data-part="live"></p>`;

  function createViewer() {
    const { element, still } = Site;
    const dialog = element("dialog", { class: "maps-viewer", "aria-labelledby": "maps-city" });
    dialog.innerHTML = VIEWER;
    document.body.append(dialog);

    const stageNode = dialog.querySelector(".maps-stage");
    const sheet = dialog.querySelector(".maps-sheet");
    const about = dialog.querySelector("#maps-about");
    const city = dialog.querySelector("#maps-city");
    const parts = Object.fromEntries([...dialog.querySelectorAll("[data-part]")].map((node) => [node.dataset.part, node]));
    const mono = Site.fontStack("font-mono");
    let tone = null;
    Site.onTheme(() => { tone = null; });

    let links = [];
    let reveal = null;
    let card = null;
    let mouse = null;

    // What the stage shows now, where it is going and how fast it gets there.
    let view = { x: 0.5, y: TALL / 2, width: 1 };
    let goal = view;
    let pace = 12;
    // How far the background has come up behind the poster, from 0 to 1.
    let veil = 0;
    let veilGoal = 0;
    // The poster that makes room for the next one, and how far that has come.
    let leaving = null;
    let mix = 1;

    let frame = null;
    let box = { x: 0, y: 0, width: 1, height: 1 };
    let whole = 1;
    let most = 1;
    let line = "";
    let talk = 0;

    const stage = Site.stage(stageNode, { paint, resize });
    const motion = Site.loop(stageNode, tick);

    // The map gets the room that the title block leaves free, beside it on a wide
    // screen and above it on a phone.
    function measure() {
      const width = stageNode.clientWidth;
      const height = stageNode.clientHeight;
      const beside = sheet.offsetWidth < width * 0.7;
      frame = beside ? { left: 30, top: 30, right: width - 16, bottom: height - 16 } : null;
      dialog.toggleAttribute("data-framed", beside);
      const left = beside ? 56 : 18;
      const right = beside ? sheet.offsetLeft - 26 : width - 18;
      const top = beside ? 56 : 60;
      const bottom = beside ? height - 42 : sheet.offsetTop - 18;
      box = { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: Math.max(80, bottom - top) };
      whole = Math.min(box.width, box.height / TALL);
      // Past two screen pixels for one picture pixel there is nothing new to see.
      const sharp = (2 * DETAIL_WIDTH) / (window.devicePixelRatio || 1);
      most = Math.max(whole, Math.min(sharp, (whole * card.poster.spec.radiusKm) / LEAST_RADIUS));
    }

    function resize() {
      if (!card || !veilGoal) return;
      const zoom = goal.width / whole;
      measure();
      goal = settle({ ...goal, width: whole * zoom });
      if (veil === 1) view = goal;
    }

    const wholeView = () => ({ x: 0.5, y: TALL / 2, width: whole });
    const isWhole = () => goal.width < whole * 1.005;
    const settle = (next) => contain({ ...next, width: clamp(next.width, whole, most) }, box);
    const toPoster = (x, y) => ({ x: view.x + (x - box.x) / view.width, y: view.y + (y - box.y) / view.width });
    const toScreen = ({ x, y }) => ({ x: box.x + (x - view.x) * view.width, y: box.y + (y - view.y) * view.width });

    // The picture on the page, as a view of this stage, so that a poster can lift
    // off the page and go back to its place.
    function onPage({ image }) {
      const { left, top, width } = image.getBoundingClientRect();
      return { x: (box.x - left) / width, y: (box.y - top) / width, width };
    }

    function paintPoster(ctx, { detail, theme }, at, alpha, dpr) {
      const snap = (value) => Math.round(value * dpr) / dpr;
      const area = [snap(box.x - at.x * at.width), snap(box.y - at.y * at.width), snap(at.width), snap(at.width * TALL)];
      const picture = pictures.get(detail)?.picture;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = theme.paper;
      ctx.fillRect(...area);
      if (picture) ctx.drawImage(picture, ...area);
    }

    // Longitude along the top and latitude along the side, as on a survey sheet.
    function paintFrame(ctx) {
      const { left, top, right, bottom } = frame;
      const { place, ground, perRadian } = card.projection;
      const [from, to] = [toPoster(left, bottom), toPoster(right, top)].map(({ x, y }) => ground(x, y));
      const degree = perRadian * RAD * view.width;
      const digits = (step) => Math.max(2, Math.ceil(-Math.log10(step) - 1e-9));

      // The frame is also the focus mark of the stage, which fills the screen.
      const focused = stageNode.matches(":focus-visible");
      ctx.strokeStyle = focused ? tone.text : tone["line-strong"];
      ctx.lineWidth = focused ? 2 : 1;
      ctx.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - 1);
      ctx.strokeStyle = tone["line-strong"];
      ctx.lineWidth = 1;
      ctx.fillStyle = tone["text-3"];
      ctx.font = `11px ${mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.beginPath();
      const across = roundAbove(132 / degree);
      for (let lon = Math.ceil(from.lon / across) * across; lon < to.lon; lon += across) {
        const x = Math.round(toScreen(place(card.poster.lat, lon)).x) + 0.5;
        ctx.moveTo(x, top - 6);
        ctx.lineTo(x, top);
        if (x > left + 34 && x < right - 34) ctx.fillText(longitude(lon, digits(across)), x, top - 15);
      }
      const up = roundAbove((132 * Math.cos(card.poster.lat * RAD)) / degree);
      for (let lat = Math.ceil(from.lat / up) * up; lat < to.lat; lat += up) {
        const y = Math.round(toScreen(place(lat, card.poster.lon)).y) + 0.5;
        ctx.moveTo(left - 6, y);
        ctx.lineTo(left, y);
        if (y < top + 34 || y > bottom - 34) continue;
        ctx.save();
        ctx.translate(left - 15, y);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(latitude(lat, digits(up)), 0, 0);
        ctx.restore();
      }
      ctx.stroke();

      if (!mouse) return;
      ctx.strokeStyle = tone.text;
      ctx.beginPath();
      ctx.moveTo(mouse.x, top - 10);
      ctx.lineTo(mouse.x, top);
      ctx.moveTo(left - 10, mouse.y);
      ctx.lineTo(left, mouse.y);
      ctx.stroke();
    }

    // Without a mouse the numbers belong to the middle, so the middle is marked.
    function paintCentre(ctx) {
      const x = Math.round(box.x) + 0.5;
      const y = Math.round(box.y) + 0.5;
      for (const [color, thick] of [[card.theme.paper, 5], [card.theme.mark, 1.5]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = thick;
        ctx.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          ctx.moveTo(x + dx * 5, y + dy * 5);
          ctx.lineTo(x + dx * 14, y + dy * 14);
        }
        ctx.stroke();
      }
    }

    function paint(ctx, { width, height, dpr }) {
      ctx.clearRect(0, 0, width, height);
      if (!card) return;
      tone ??= Site.colors("bg", "line-strong", "text", "text-3");
      // The cheap setting breaks thin streets into dots when the poster is small.
      ctx.imageSmoothingQuality = "high";
      ctx.globalAlpha = veil;
      ctx.fillStyle = tone.bg;
      ctx.fillRect(0, 0, width, height);
      ctx.save();
      if (frame && veil === 1) {
        ctx.beginPath();
        ctx.rect(frame.left, frame.top, frame.right - frame.left, frame.bottom - frame.top);
        ctx.clip();
      }
      if (leaving) paintPoster(ctx, leaving.card, leaving.view, 1 - mix, dpr);
      paintPoster(ctx, card, view, mix, dpr);
      ctx.globalAlpha = veil;
      if (!mouse) paintCentre(ctx);
      ctx.restore();
      ctx.globalAlpha = veil;
      if (frame) paintFrame(ctx);
      ctx.globalAlpha = 1;
      write();
    }

    function write() {
      const metre = 1 / metresPerPixel(card.poster, view.width);
      const metres = roundBelow(148 / metre);
      parts.bar.style.width = `${metres * metre}px`;
      parts.bar.style.setProperty("--parts", String(metres).startsWith("5") ? 5 : 4);
      parts.length.textContent = distance(metres);

      const spot = mouse && toPoster(mouse.x, mouse.y);
      const inside = spot && spot.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= TALL;
      const { x, y } = inside ? spot : view;
      parts.where.textContent = inside ? "Pointer" : "Centre";
      parts.position.textContent = position(card.projection.ground(x, y));
      writeLine(veilGoal ? goal.width / whole : 1);
    }

    function writeLine(zoom) {
      const next = lineFor(card.poster, goal, zoom);
      if (next === line) return;
      line = next;
      parts.origin.textContent = zoom < 1.01 ? "The line that made it" : "The line that makes this view";
      parts.copy.dataset.copy = line;
      parts.line.replaceChildren(...lineNodes(line));
    }

    const say = (text) => { parts.live.textContent = text; };

    // Tell a visitor who cannot see the map where the keys have moved it, once
    // the keys are at rest.
    function sayPlace() {
      clearTimeout(talk);
      talk = setTimeout(() => {
        const across = 2 * card.poster.spec.radiusKm * Math.min(1, box.width / goal.width);
        say(`Centre ${position(card.projection.ground(goal.x, goal.y))}, ${round(across, 1)} km from side to side`);
      }, 600);
    }

    function setCard(next) {
      card = next;
      const { poster, image } = card;
      const index = links.indexOf(card.link);
      const near = (step) => cardOf(links[(index + step + links.length) % links.length]);
      const label = (action, text) => dialog.querySelector(`[data-do="${action}"]`).setAttribute("aria-label", text);
      city.replaceChildren(poster.city, " ", element("em", { text: poster.country }));
      about.textContent = image.alt;
      stageNode.setAttribute("aria-label", `Map of ${poster.city}. Arrow keys move it, plus and minus zoom, 0 shows all of it`);
      parts.count.textContent = `${index + 1} of ${links.length}`;
      parts.streets.textContent = poster.streets.toLocaleString("en-US");
      parts.credit.replaceChildren(
        poster.tiles ? element("a", { href: "https://openmaptiles.org/", text: "©\u00a0OpenMapTiles" }) : "", " ",
        element("a", { href: "https://www.openstreetmap.org/copyright", text: "©\u00a0OpenStreetMap contributors" }),
      );
      label("back", `Previous city, ${near(-1).poster.city}`);
      label("next", `Next city, ${near(1).poster.city}`);
      writeLine(1);
      // Both neighbours get ready early, so that the next sheet comes in at once.
      [near(1), near(-1), card].forEach((each) => {
        each.image.loading = "eager";
        firstPicture(each);
      });
      detailPicture(card).sharp.then(stage.repaint);
      measure();
    }

    function tick(seconds) {
      const share = 1 - Math.exp(-seconds * pace);
      view = between(view, goal, share);
      veil += (veilGoal - veil) * share;
      mix += (1 - mix) * share;
      const left = Math.abs(view.width - goal.width) + Math.hypot(view.x - goal.x, view.y - goal.y) * goal.width;
      const done = left < 0.4 && Math.abs(veil - veilGoal) < 0.01 && mix > 0.99;
      if (done) arrive();
      stage.draw();
      return !done;
    }

    function arrive() {
      view = goal;
      veil = veilGoal;
      mix = 1;
      leaving = null;
      if (!veilGoal) dialog.close();
    }

    function go(next, speed = 14) {
      goal = next;
      pace = speed;
      if (!still()) motion.start();
      else {
        arrive();
        stage.repaint();
      }
    }

    const zoomTo = (width, dx, dy) => go(settle(zoomAt(goal, clamp(width, whole, most), dx, dy)));
    const push = (dx, dy) => go(settle({ ...goal, x: goal.x + dx / goal.width, y: goal.y + dy / goal.width }));

    function turn(step) {
      if (!veilGoal || links.length < 2) return;
      leaving = { card, view };
      mix = 0;
      setCard(cardOf(links[(links.indexOf(card.link) + step + links.length) % links.length]));
      // The next sheet comes in from its own side.
      view = { ...wholeView(), x: 0.5 - (step * 56) / whole };
      go(wholeView(), 11);
      say(`${card.poster.city}, ${card.poster.country}, ${parts.count.textContent}`);
    }

    function open(fromLinks, link, showOnPage, pointer) {
      links = fromLinks;
      reveal = showOnPage;
      mouse = pointer;
      leaving = null;
      mix = 1;
      veil = 0;
      veilGoal = 1;
      say("");
      dialog.showModal();
      dialog.dataset.open = "";
      setCard(cardOf(link));
      goal = view = onPage(card);
      stageNode.focus({ preventScroll: true });
      // The poster stays on the page until its picture is ready to lift off.
      firstPicture(card).first.then(() => {
        if (!veilGoal || card.link !== link) return;
        link.dataset.out = "";
        view = onPage(card);
        go(wholeView(), 9);
        stage.draw();
      });
    }

    function leave() {
      if (!veilGoal) return;
      clearTimeout(talk);
      veilGoal = 0;
      delete dialog.dataset.open;
      reveal(card.link);
      links.forEach((link) => link.toggleAttribute("data-out", link === card.link));
      go(onPage(card), 12);
    }

    // ---- Mouse, fingers, wheel and keys

    const fingers = new Map();
    let moved = 0;
    let speed = { x: 0, y: 0, at: 0 };
    let tap = { x: 0, y: 0, at: 0 };

    // One finger and two fingers use the same sums. The middle of the fingers
    // moves the map, and the distance between them zooms it.
    function grip() {
      const [a, b = a] = fingers.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)) };
    }

    stageNode.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      stageNode.setPointerCapture(event.pointerId);
      if (!fingers.size) moved = 0;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      speed = { x: 0, y: 0, at: event.timeStamp };
      if (veil === 1) goal = view;
    });

    stageNode.addEventListener("pointermove", (event) => {
      mouse = event.pointerType === "mouse" ? { x: event.clientX, y: event.clientY } : null;
      stage.repaint();
      if (!fingers.has(event.pointerId)) return;
      const before = grip();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const after = grip();
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      moved += Math.abs(dx) + Math.abs(dy) + Math.abs(after.spread - before.spread);
      if (moved < 4 || !veilGoal) return;
      dialog.dataset.held = "";
      const time = Math.max(1, event.timeStamp - speed.at);
      const keep = Math.exp(-time / 40);
      speed = {
        x: speed.x * keep + (dx / time) * (1 - keep),
        y: speed.y * keep + (dy / time) * (1 - keep),
        at: event.timeStamp,
      };
      const width = clamp((view.width * after.spread) / before.spread, whole, most);
      const zoomed = zoomAt(view, width, after.x - box.x, after.y - box.y);
      goal = settle({ ...zoomed, x: zoomed.x - dx / width, y: zoomed.y - dy / width });
      arrive();
    });

    function release(event) {
      if (!fingers.delete(event.pointerId) || fingers.size) return;
      delete dialog.dataset.held;
      if (event.type === "pointercancel" || veil < 1) return;
      if (moved >= 4) {
        // A quick throw glides on a little.
        const fresh = event.timeStamp - speed.at < 80 && Math.hypot(speed.x, speed.y) > 0.15;
        if (fresh && !still()) push(-speed.x * 190, -speed.y * 190);
        return;
      }
      const { clientX: x, clientY: y, timeStamp: at } = event;
      const twice = at - tap.at < 340 && Math.hypot(x - tap.x, y - tap.y) < 24;
      tap = { x, y, at: twice ? 0 : at };
      const spot = toPoster(x, y);
      if (spot.x < 0 || spot.x > 1 || spot.y < 0 || spot.y > TALL) leave();
      else if (twice) zoomTo(goal.width * (event.shiftKey ? 0.5 : 2), x - box.x, y - box.y);
    }

    stageNode.addEventListener("pointerup", release);
    stageNode.addEventListener("pointercancel", release);
    stageNode.addEventListener("pointerleave", () => {
      mouse = null;
      stage.repaint();
    });
    stageNode.addEventListener("focus", stage.repaint);
    stageNode.addEventListener("blur", stage.repaint);

    dialog.addEventListener("wheel", (event) => {
      if (event.target.closest(".maps-sheet") && sheet.scrollHeight > sheet.clientHeight) return;
      event.preventDefault();
      if (!veilGoal) return;
      // Some browsers count lines instead of pixels, and a pinch on a trackpad
      // arrives as a wheel with Ctrl held and small steps.
      const pixels = clamp(event.deltaY * (event.deltaMode ? 24 : 1), -240, 240);
      zoomTo(goal.width * Math.exp(-pixels * (event.ctrlKey ? 0.01 : 0.0019)), event.clientX - box.x, event.clientY - box.y);
    }, { passive: false });

    // Safari on a Mac reports a pinch on the trackpad only through these events.
    let pinch = 1;
    stageNode.addEventListener("gesturestart", (event) => {
      event.preventDefault();
      pinch = 1;
    });
    stageNode.addEventListener("gesturechange", (event) => {
      event.preventDefault();
      if (fingers.size) return;
      zoomTo((goal.width * event.scale) / pinch, event.clientX - box.x, event.clientY - box.y);
      pinch = event.scale;
    });

    const actions = {
      close: leave,
      back: () => turn(-1),
      next: () => turn(1),
      in: () => zoomTo(goal.width * 1.6),
      out: () => zoomTo(goal.width / 1.6),
    };

    dialog.addEventListener("click", (event) => {
      actions[event.target.closest("[data-do]")?.dataset.do]?.();
    });

    dialog.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const far = event.shiftKey ? 260 : 90;
      const run = {
        ArrowLeft: () => (isWhole() ? turn(-1) : push(-far, 0)),
        ArrowRight: () => (isWhole() ? turn(1) : push(far, 0)),
        ArrowUp: () => push(0, -far),
        ArrowDown: () => push(0, far),
        PageUp: actions.back,
        PageDown: actions.next,
        "+": actions.in,
        "=": actions.in,
        "-": actions.out,
        _: actions.out,
        0: () => go(wholeView()),
      }[event.key];
      if (!run) return;
      event.preventDefault();
      const before = card;
      mouse = null;
      run();
      if (card === before) sayPlace();
    });

    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      leave();
    });

    dialog.addEventListener("close", () => {
      motion.stop();
      veilGoal = 0;
      delete dialog.dataset.open;
      links.forEach((link) => link.removeAttribute("data-out"));
      card.link.focus({ preventScroll: true });
    });

    return { open };
  }

  // ---- Town and wall

  let lens = null;
  let viewer = null;

  // `reveal` brings a poster into sight on the page, so that the viewer can put
  // it back in its place.
  function gallery(host, reveal) {
    const links = [...host.querySelectorAll("[data-map]")];

    host.addEventListener("pointermove", (event) => {
      const link = event.pointerType === "mouse" && !event.buttons && event.target.closest("[data-map]");
      if (link) (lens ??= createLens()).show(link, event.clientX, event.clientY);
      else lens?.hide();
    });
    host.addEventListener("pointerleave", () => lens?.hide());

    if (!window.HTMLDialogElement) return links;
    links.forEach((link) => link.setAttribute("aria-haspopup", "dialog"));
    let byMouse = false;
    host.addEventListener("pointerdown", (event) => { byMouse = event.pointerType === "mouse"; });
    host.addEventListener("click", (event) => {
      const link = event.target.closest("[data-map]");
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      lens?.hide();
      // A click from the keyboard has a count of 0 and no useful place.
      const mouse = byMouse && event.detail ? { x: event.clientX, y: event.clientY } : null;
      (viewer ??= createViewer()).open(links, link, reveal, mouse);
    });
    return links;
  }

  function mountWall(host) {
    const [city, code] = ["city", "line"].map((name) => host.querySelector(`[data-part="${name}"]`));
    gallery(host, (link) => {
      const { top, bottom } = link.getBoundingClientRect();
      if (top < 0 || bottom > window.innerHeight) link.scrollIntoView({ block: "center", behavior: "instant" });
    });

    // The words show the line behind the poster in hand.
    function read({ target }) {
      const link = target.closest("[data-map]");
      if (!link) return;
      const { poster } = cardOf(link);
      if (city.textContent === poster.city) return;
      city.textContent = poster.city;
      code.replaceChildren(...lineNodes(JSON.stringify(poster.spec)));
    }
    host.addEventListener("pointerover", read);
    host.addEventListener("focusin", read);
  }

  // One poster at a time on the home page. Every poster is in the page as a link,
  // so the viewer can walk through all ten.
  function mountTown(host) {
    const print = host.querySelector(".town__print");
    const after = host.querySelector(".town__after");
    const names = [...host.querySelectorAll("[data-city]")];
    const part = (name) => host.querySelector(`[data-part="${name}"]`);
    const links = gallery(print, (link) => show(links.indexOf(link), true));
    const nameOf = (link) => names.find((name) => name.dataset.city === link.dataset.map);
    let current = 0;
    let out = 1;

    const printing = Site.loop(print, (seconds) => {
      if (out === 1) return false;
      out = Site.still() ? 1 : Math.min(1, out + seconds / 1.1);
      const link = links[current];
      link.style.setProperty("--out", 1 - (1 - out) ** 2);
      if (out === 1) settle();
      return out < 1;
    });

    function settle() {
      delete links[current].dataset.fresh;
      links.forEach((link, i) => { link.hidden = i !== current; });
    }

    function show(index, atOnce = false) {
      const link = links[index];
      if (index === current && out === 1) return;
      settle();
      current = index;
      const { poster, image } = cardOf(link);
      names.forEach((name) => name.removeAttribute("aria-current"));
      nameOf(link).setAttribute("aria-current", "true");
      part("line").replaceChildren(...lineNodes(JSON.stringify(poster.spec)));
      part("count").textContent = poster.streets.toLocaleString("en-US");
      part("tiles").hidden = !poster.tiles;
      const next = links[(index + 1) % links.length];
      const nextImage = after.querySelector("img");
      nextImage.srcset = cardOf(next).image.srcset;
      after.setAttribute("aria-label", `Next city, ${cardOf(next).poster.city}`);

      image.loading = "eager";
      link.hidden = false;
      if (atOnce || Site.still()) {
        out = 1;
        settle();
        return;
      }
      link.dataset.fresh = "";
      link.style.setProperty("--out", 0);
      out = 0;
      // A poster that has not arrived yet would come out empty.
      image.decode().catch(() => {}).then(() => { if (links[current] === link) printing.start(); });
    }

    names.forEach((name) => {
      const index = links.findIndex((link) => link.dataset.map === name.dataset.city);
      name.addEventListener("pointerenter", () => { new Image().srcset = cardOf(links[index]).image.srcset; }, { once: true });
      name.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        show(index);
      });
    });
    after.hidden = false;
    after.addEventListener("click", () => show((current + 1) % links.length));

    // A finger can push the poster aside to get the next one.
    let from = null;
    print.addEventListener("pointerdown", (event) => { from = event.pointerType === "mouse" ? null : event.clientX; });
    print.addEventListener("pointermove", (event) => {
      if (from === null || Math.abs(event.clientX - from) < 36) return;
      show((current + (event.clientX < from ? 1 : links.length - 1)) % links.length);
      from = null;
    });

    // The first poster comes out once, when the visitor gets here.
    if (Site.still()) return;
    const first = links[0];
    first.dataset.fresh = "";
    first.style.setProperty("--out", 0);
    out = 0;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.at(-1).isIntersecting) return;
      seen.disconnect();
      cardOf(first).image.decode().catch(() => {}).then(() => printing.start());
    }, { threshold: 0.35 });
    seen.observe(print);
  }

  if (typeof window !== "undefined") {
    window.Site.figure("maps-town", mountTown);
    window.Site.figure("maps-wall", mountWall);
  }
  if (typeof module !== "undefined") {
    module.exports = {
      DETAIL_WIDTH, TALL, between, contain, distance, entries, lineFor, metresPerPixel, position,
      projection, roundAbove, roundBelow, zoomAt,
    };
  }
})();

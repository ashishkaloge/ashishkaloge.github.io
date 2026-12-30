// Two sheets drawn by Map Design, made live for the Maps page. The maps and their
// colours are the tool's own output (js/data/atlas-*.js). This file adds the
// pointing, the ranking, the ship and the time scale.
(function () {
  "use strict";

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  // ---------------------------------------------------------------------------
  // Population change

  const percent = (value) => `${value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}%`;

  function ordinal(n) {
    const teen = n % 100 > 10 && n % 100 < 14;
    return `${n}${(!teen && ["", "st", "nd", "rd"][n % 10]) || "th"}`;
  }

  // Two pairs of states share a percentage at two decimals, so the order comes
  // from the head counts behind it.
  const rank = (states) => [...states].sort((a, b) => b.to / b.from - a.to / a.from);

  const classOf = (value, breaks) => breaks.filter((limit) => value >= limit).length;

  // The state an arrow key should reach. A state that lies more to the side than
  // ahead costs extra, so the step goes the way the arrow points.
  function neighbour(states, from, [ux, uy]) {
    const [x, y] = states[from].short;
    let best = from;
    let score = Infinity;
    states.forEach((state, i) => {
      const dx = state.short[0] - x;
      const dy = state.short[1] - y;
      const ahead = dx * ux + dy * uy;
      const aside = Math.abs(dx * uy - dy * ux);
      if (i === from || ahead <= 0) return;
      const cost = ahead + aside * (aside > ahead ? 4 : 1);
      if (cost < score) [best, score] = [i, cost];
    });
    return best;
  }

  // Small states are hard to hit, DC most of all. This finds the closest one
  // whose own shape is too small for a pointer at the current map width.
  function smallStateNear(states, [x, y], width, reach) {
    let best = -1;
    let gap = reach;
    states.forEach((state, i) => {
      if (state.short[2] < width * 2) return;
      const distance = Math.hypot(state.short[0] - x, state.short[1] - y);
      if (distance < gap) [best, gap] = [i, distance];
    });
    return best;
  }

  // ---------------------------------------------------------------------------
  // Voyage. The ship's place is one number. 9 is the tenth port, and 9.5 is half
  // of the way from there to the eleventh.

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // "Dec 1831" as a running count of months.
  function monthNumber(date) {
    const [month, year] = date.split(" ");
    return Number(year) * 12 + MONTHS.findIndex((name) => name.startsWith(month));
  }

  const monthName = (n) => `${MONTHS[n % 12]} ${Math.floor(n / 12)}`;

  // The map gives a month for each port and no day. A port sits in the middle of
  // its month, and ports that share a month share it evenly.
  function calendar(dates) {
    const months = dates.map(monthNumber);
    return months.map((month, i) => {
      const first = months.indexOf(month);
      const sharing = months.lastIndexOf(month) - first + 1;
      return month + (i - first + 1) / (sharing + 1);
    });
  }

  // The ship rests a little around each date, so the scale has a catch at ports.
  const restAt = (gap) => Math.min(0.2, gap / 4);

  function placeAt(times, time) {
    let port = 0;
    while (port < times.length - 1 && times[port + 1] <= time) port++;
    if (port === times.length - 1) return port;
    const gap = times[port + 1] - times[port];
    const rest = restAt(gap);
    return port + clamp((time - times[port] - rest) / (gap - 2 * rest), 0, 1);
  }

  function timeAt(times, place) {
    const port = Math.floor(place);
    if (port === place) return times[port];
    const gap = times[port + 1] - times[port];
    const rest = restAt(gap);
    return times[port] + rest + (place - port) * (gap - 2 * rest);
  }

  // The route as points. `part` is the share of the leg that is behind, in real
  // kilometres. `run` is the length on the paper so far. The ship leaves the map
  // at the left edge and returns at the right one, and `flat` keeps counting
  // through that, so a finger can follow the line across the edge.
  function trackOf(legs) {
    let shift = 0;
    let run = 0;
    return legs.map(({ lines }) => {
      const points = [];
      const length = lines.at(-1).at(-1)[2];
      lines.forEach((line, n) => {
        if (n) shift += line[0][0] - lines[n - 1].at(-1)[0];
        line.forEach(([x, y, km], i) => {
          const last = points.at(-1);
          if (last && i) run += Math.hypot(x - last.x, y - last.y);
          points.push({ x, y, run, part: km / length, flat: x - shift, cut: Boolean(n && !i) });
        });
      });
      return points;
    });
  }

  // One leg up to the ship, as an SVG path, and where the ship is.
  function sail(points, part) {
    let path = "";
    let i = 0;
    for (; i < points.length && points[i].part <= part; i++) {
      path += `${i && !points[i].cut ? "L" : "M"}${points[i].x} ${points[i].y}`;
    }
    const a = points[i - 1];
    const b = points[i] ?? a;
    const share = b.part > a.part ? (part - a.part) / (b.part - a.part) : 0;
    const x = a.x + (b.x - a.x) * share;
    const y = a.y + (b.y - a.y) * share;
    return { path: share ? `${path}L${x.toFixed(1)} ${y.toFixed(1)}` : path, x, y };
  }

  // The place on the route closest to a pointer. It looks only a little way
  // ahead and back, because the route crosses itself in the Atlantic.
  function follow(track, place, [x, y], reach) {
    const leg = Math.min(Math.floor(place), track.length - 1);
    const here = track[leg].findLast((point) => point.part <= place - leg).run;
    let best = place;
    let gap = Infinity;
    track.forEach((points, n) => {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        if (b.cut || b.run <= a.run || b.run < here - reach || a.run > here + reach) continue;
        const dx = b.flat - a.flat;
        const dy = b.y - a.y;
        const share = clamp(((x - a.flat) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
        const distance = Math.hypot(x - a.flat - dx * share, y - a.y - dy * share);
        if (distance < gap) [gap, best] = [distance, n + a.part + (b.part - a.part) * share];
      }
    });
    return best;
  }

  if (typeof module !== "undefined") {
    module.exports = { calendar, classOf, follow, monthName, monthNumber, neighbour, ordinal, percent, placeAt, rank, sail, smallStateNear, timeAt, trackOf };
  }
  if (typeof window === "undefined") return;

  // ---------------------------------------------------------------------------
  // In the browser

  const { element } = Site;
  const count = (value) => value.toLocaleString("en-US");

  function set(node, attributes) {
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  // Text that did not change is left alone, so the page has nothing to redraw.
  function write(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function svg(tag, attributes = {}, ...children) {
    const node = set(document.createElementNS("http://www.w3.org/2000/svg", tag), attributes);
    node.append(...children);
    return node;
  }

  // Runs `pick` for a mouse that passes over, for a tap and for a sideways drag.
  // A finger that only scrolls the page changes nothing.
  function pointing(node, pick) {
    let start = null;
    node.addEventListener("pointerdown", (event) => { start = event.pointerType === "mouse" ? null : event.clientX; });
    node.addEventListener("pointermove", (event) => {
      if (start !== null && Math.abs(event.clientX - start) < 10) return;
      start = null;
      pick(event);
    });
    node.addEventListener("click", pick);
  }

  // The named places in the page that a figure fills in.
  const partsOf = (host) => Object.fromEntries([...host.querySelectorAll("[data-part]")].map((node) => [node.dataset.part, node]));

  Site.figure("atlas-change", (host) => {
    const data = Site.data.atlasChange;
    const states = rank(data.states);
    const [mapWidth, mapHeight] = data.size;
    const last = states.length - 1;
    const parts = partsOf(host);
    const colorOf = (state) => data.colors[classOf(state.change, data.breaks)];
    const describe = (i) => `${states[i].name}, ${percent(states[i].change)}, ${ordinal(i + 1)} of ${states.length}`;
    let current = -1;
    let plot = null;

    // The map
    const shapes = states.map((state, i) => svg("path", { d: state.shape, fill: colorOf(state), role: "option", tabindex: -1, "aria-label": describe(i), "aria-selected": "false", "data-state": i }));
    // White passes the contrast that small text needs only on the two end classes.
    const names = states.map((state) => svg("text", { class: [0, 5].includes(classOf(state.change, data.breaks)) ? "atlas-name atlas-name--light" : "atlas-name" }));
    const lift = [svg("path", { class: "atlas-lift__edge" }), svg("path", { class: "atlas-lift__line" })];
    const map = svg("svg", { class: "atlas-us", viewBox: `0 0 ${mapWidth} ${mapHeight}`, role: "listbox", "aria-label": "Map of the 50 states and DC. Arrow keys move from state to state." },
      svg("g", { class: "atlas-states" }, ...shapes),
      svg("path", { class: "atlas-borders", d: data.borders }),
      svg("g", { class: "atlas-lift" }, ...lift),
      svg("g", { "aria-hidden": "true" }, ...names));
    const board = element("div", { class: "atlas-change__map" }, map);

    // The ranking
    const grid = data.breaks.map((value) => ({
      value,
      line: svg("line", { class: value ? "atlas-grid" : "atlas-grid atlas-grid--zero" }),
      text: svg("text", { class: "atlas-tick" }, `${value < 0 ? "−" : ""}${Math.abs(value)}%`),
    }));
    const columns = states.map((state) => ({
      stem: svg("line", { class: "atlas-stem" }),
      dot: svg("circle", { class: "atlas-dot", fill: colorOf(state) }),
      code: svg("text", { class: "atlas-code" }, state.code),
    }));
    const ring = svg("circle", { class: "atlas-ring" });
    const tag = svg("text", { class: "atlas-tag" });
    const drawing = svg("svg", { class: "atlas-rank__plot", "aria-hidden": "true" },
      ...grid.flatMap(({ line, text }) => [line, text]),
      ...columns.map(({ stem }) => stem), ...columns.map(({ dot }) => dot), ...columns.map(({ code }) => code), ring, tag);
    const slider = element("input", { class: "atlas-rank__input", type: "range", min: 1, max: states.length, value: 1, "aria-label": "States by growth, from the most to the least" });
    const ranking = element("div", { class: "atlas-rank" }, slider, drawing);

    const legend = element("div", { class: "atlas-legend", "aria-hidden": "true" },
      element("p", { class: "atlas-legend__title", text: "Population change" }),
      element("ol", { class: "atlas-legend__bar" }, ...data.colors.map((color, i) => element("li", { style: `background:${color}` },
        i ? element("span", { text: `${data.breaks[i - 1]}%`.replace("-", "−") }) : null))));

    function choose(i) {
      if (i === current) return;
      const state = states[i];
      if (current >= 0) {
        set(shapes[current], { "aria-selected": "false", tabindex: -1 });
        columns[current].stem.classList.remove("is-on");
        columns[current].code.classList.remove("is-on");
      }
      current = i;
      set(shapes[i], { "aria-selected": "true", tabindex: 0 });
      columns[i].stem.classList.add("is-on");
      columns[i].code.classList.add("is-on");
      lift.forEach((path) => path.setAttribute("d", state.shape));
      slider.value = i + 1;
      slider.setAttribute("aria-valuetext", describe(i));
      parts.now.style.setProperty("--class", colorOf(state));
      write(parts.value, percent(state.change));
      write(parts.name, state.name);
      write(parts.place, `${ordinal(i + 1)} of ${states.length}`);
      write(parts.before, count(state.from));
      write(parts.after, count(state.to));
      mark();
    }

    function mark() {
      if (!plot) return;
      const state = states[current];
      const x = plot.x(current);
      set(ring, { cx: x, cy: plot.y(state.change), fill: colorOf(state) });
      // The name stands above the dot, and never on the zero line.
      const side = current < states.length * 0.2 ? "start" : current > states.length * 0.8 ? "end" : "middle";
      set(tag, { x: x + { start: -6, middle: 0, end: 6 }[side], y: plot.y(Math.max(0, state.change)) - 14, "text-anchor": side });
      tag.textContent = state.name;
    }

    function layout() {
      const { width } = map.getBoundingClientRect();
      const { clientWidth: w, clientHeight: h } = ranking;
      if (!width || !w) return;
      const left = w > 560 ? 36 : 28;
      const step = (w - left) / states.length;
      // Codes need 20 pixels each. With less room they take turns on two rows,
      // and on a phone the name over the dot is enough.
      const rows = step >= 20 ? 1 : step >= 11 ? 2 : 0;
      const top = 28;
      const bottom = h - [8, 26, 38][rows];
      const high = states[0].change;
      const unit = (bottom - top) / (high - states[last].change);
      plot = { left, step, x: (i) => left + (i + 0.5) * step, y: (v) => top + (high - v) * unit };

      drawing.setAttribute("viewBox", `0 0 ${w} ${h}`);
      // A label that would touch the one below it stays away.
      let below = Infinity;
      grid.forEach(({ value: v, line, text }) => {
        const y = plot.y(v);
        const room = v < 0 ? y - plot.y(0) > 11 : below - y > 11;
        if (room) below = y;
        set(line, { x1: left, x2: w, y1: y, y2: y });
        set(text, { x: left - 8, y: y + 4, visibility: room ? "visible" : "hidden" });
      });
      columns.forEach(({ stem, dot, code }, i) => {
        const x = plot.x(i);
        const y = plot.y(states[i].change);
        set(stem, { x1: x, x2: x, y1: plot.y(0), y2: y });
        set(dot, { cx: x, cy: y, r: Math.min(4.5, step * 0.42) });
        set(code, { x, y: h - 4 - (rows === 2 && i % 2 === 0 ? 12 : 0), visibility: rows ? "visible" : "hidden" });
      });
      ring.setAttribute("r", rows ? 7 : 5.5);

      // A label shows only where it fits inside its own state at 11 pixels. A
      // phone gets the two letter codes alone, so the map does not mix both.
      const k = width / mapWidth;
      names.forEach((text, i) => {
        const { long, short } = states[i];
        const spot = width >= Math.max(long[2], 500) ? long : width >= short[2] ? short : null;
        text.textContent = spot && (spot === long ? states[i].name : states[i].code);
        if (spot) set(text, { x: spot[0], y: spot[1] + 3.9 / k, "font-size": 11 / k });
      });
      mark();
    }

    // The first look runs from the state that lost the most people to the one that
    // grew the most. It shows what the row of dots is for, and it stops as soon as
    // the visitor takes over.
    let run = 0;
    const opening = Site.loop(board, (seconds) => {
      if (run === 1) return false;
      run = Site.still() ? 1 : Math.min(1, run + seconds / 2.6);
      choose(Math.round(last * (1 - run) ** 2.2));
      return run < 1;
    });

    function pick(i) {
      run = 1;
      opening.stop();
      choose(i);
    }

    // Any pointer finds a state, and it stays found after the pointer leaves.
    function pointAt(event) {
      const box = map.getBoundingClientRect();
      const k = mapWidth / box.width;
      const at = [(event.clientX - box.left) * k, (event.clientY - box.top) * k];
      const near = smallStateNear(states, at, box.width, (event.pointerType === "mouse" ? 8 : 14) * k);
      const under = document.elementFromPoint(event.clientX, event.clientY)?.dataset.state;
      if (near >= 0) pick(near);
      else if (under) pick(Number(under));
    }
    pointing(map, pointAt);
    // Both listeners sit on the box around the map. Chrome gives an SVG with a
    // focus listener a tab stop of its own.
    board.addEventListener("focusin", (event) => pick(Number(event.target.dataset.state)));
    board.addEventListener("keydown", (event) => {
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      const next = way ? neighbour(states, current, way) : { Home: 0, End: last }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      shapes[next].focus({ preventScroll: true });
    });

    pointing(ranking, (event) => pick(clamp(Math.floor((Site.point(event, ranking).x - plot.left) / plot.step), 0, last)));
    slider.addEventListener("input", () => pick(slider.value - 1));

    const sheet = host.querySelector(".atlas-sheet");
    sheet.prepend(legend, board, ranking);
    choose(Site.still() ? 0 : last);
    opening.start();
    new ResizeObserver(layout).observe(ranking);
    new ResizeObserver(layout).observe(board);
  });

  // A small ship with three masts, facing right, with its waterline at 0.
  function shipDrawing() {
    // A square sail from the side, filled by wind from behind.
    const sailAt = (x, top, foot, half) => {
      const belly = top + (foot - top) * 0.55;
      return `M${x - half} ${top}H${x + half}Q${x + half + 6.5} ${belly} ${x + half + 2} ${foot}Q${x} ${foot - 3} ${x - half - 2} ${foot}Q${x - half + 4} ${belly} ${x - half} ${top}Z`;
    };
    const sails = [
      sailAt(22, -34, -18, 10), sailAt(22, -50, -36, 8.5), sailAt(22, -62, -52, 6.5),
      sailAt(-5, -38, -18, 11.5), sailAt(-5, -56, -40, 9.5), sailAt(-5, -71, -58, 7),
      "M-30.5-43L-43-51.5Q-44-38-49-27L-30.5-25Q-34-34-30.5-43Z",
      "M29.5-57L53.5-27.5L33-26Q37-41 29.5-57Z",
    ].join("");
    const hull = "M-46-19L-42-3Q-40 0-36 0H30Q37-3 42-18Q20-10.5-6-10.5Q-30-11-46-19Z";
    const rig = "M38-16L56-26M22-14V-68M-5-12V-78M-29-14V-60M56-26L22-66M47-21L22-48M22-66L-5-76M-5-76L-29-58M-29-58L-45-18M-29-24L-50-26M-29-44L-44-53";
    return element("div", { class: "atlas-ship" }, svg("svg", { viewBox: "-60 -90 120 100" },
      svg("path", { class: "atlas-ship__halo", d: hull + sails + rig }),
      svg("path", { class: "atlas-ship__rig", d: rig }),
      svg("path", { class: "atlas-ship__sail", d: sails }),
      svg("path", { class: "atlas-ship__hull", d: hull }),
      svg("path", { class: "atlas-ship__band", d: "M-43.4-11.5Q-24-5.6-2-5.6Q22-5.6 38-11.2" }),
      svg("path", { class: "atlas-ship__flag", d: "M-5-78L11-75.5L-5-72.5Z" })));
  }

  Site.figure("atlas-voyage", (host) => {
    const data = Site.data.atlasVoyage;
    const { ports, legs } = data;
    const [mapWidth, mapHeight] = data.size;
    const last = ports.length - 1;
    const times = calendar(ports.map((port) => port.date));
    const track = trackOf(legs);
    const whole = legs.map(({ lines }) => lines.map((line) => `M${line.map(([x, y]) => `${x} ${y}`).join("L")}`).join(""));
    const total = Math.round(legs.reduce((sum, leg) => sum + leg.km, 0));

    // The first picture stops at the Galápagos, with half of the route behind.
    let place = ports.findIndex((port) => port.name === "Galápagos");
    let shown = -1;
    let map = null;
    let scale = null;
    let at = null;
    let grab = null;

    // The map as the tool draws it, without the country borders of today.
    const chart = svg("svg", { class: "atlas-chart", viewBox: `0 0 ${mapWidth} ${mapHeight}` },
      svg("path", { class: "atlas-chart__ocean", d: data.ocean }),
      svg("path", { class: "atlas-chart__grid", d: data.graticule }),
      ...data.ripples.map(([width, opacity]) => svg("path", { class: "atlas-chart__ripple", d: data.land, "stroke-width": width, "stroke-opacity": opacity })),
      svg("path", { class: "atlas-chart__land", d: data.land }),
      svg("path", { class: "atlas-chart__rivers", d: data.rivers }),
      svg("path", { class: "atlas-chart__coast", d: data.land }));

    // The route, the ports and the ship
    const behind = svg("path", { class: "atlas-route" });
    const leg = svg("path", { class: "atlas-route" });
    const lines = svg("g", {},
      svg("path", { class: "atlas-route atlas-route--halo", d: whole.join("") }),
      svg("path", { class: "atlas-route atlas-route--ahead", d: whole.join("") }), behind, leg);
    const marks = ports.map((port, i) => {
      const label = svg("text", { class: "atlas-port__name" }, port.name);
      const date = svg("text", { class: "atlas-port__date" }, port.date);
      const badge = svg("circle", { class: "atlas-port__badge" });
      const node = svg("g", { class: "atlas-port", "data-port": i },
        svg("circle", { class: "atlas-port__grip", r: 15 }), badge, svg("text", { class: "atlas-port__number" }, String(i + 1)), label, date);
      return { node, label, date, badge };
    });
    const waiting = svg("g");
    const reached = svg("g", { class: "atlas-reached" });
    const ship = shipDrawing();
    const overlay = svg("svg", { class: "atlas-overlay" }, lines, waiting, reached);
    const board = element("div", { class: "atlas-voyage__map", role: "img", "aria-label": "World map with 22 numbered ports, from Plymouth in December 1831 to Falmouth in October 1836." }, chart, overlay, ship);
    const frame = element("div", { class: "atlas-voyage__frame" }, board);

    // The log
    const portName = element("p", { class: "atlas-log__port" });
    const portDate = element("p", { class: "atlas-log__date" });
    const nextLeg = element("p", { class: "atlas-log__leg" });
    const log = element("div", { class: "atlas-log" }, portName, portDate, nextLeg);

    // The time scale is the same route, straightened out into months.
    // Keys and screen readers use a real range input that goes from port to port.
    const [from, to] = [times[0], times[last]];
    const slider = element("input", { class: "atlas-time__input", type: "range", min: 1, max: ports.length, "aria-label": "Place on the voyage" });
    const timeAhead = svg("line", { class: "atlas-route atlas-route--ahead" });
    const timeBehind = svg("line", { class: "atlas-route" });
    const stops = ports.map(() => svg("circle", { class: "atlas-stop" }));
    const years = [];
    for (let year = Math.floor(from / 12); year * 12 < to; year++) {
      years.push({ year, bar: svg("rect", { class: year % 2 ? "atlas-year" : "atlas-year atlas-year--dark" }), text: svg("text", { class: "atlas-year__name" }, String(year)) });
    }
    const thumb = svg("circle", { class: "atlas-thumb" });
    const thumbNumber = svg("text", { class: "atlas-port__number" });
    const month = svg("text", { class: "atlas-month" });
    const ruler = svg("svg", { class: "atlas-time__ruler", "aria-hidden": "true" },
      timeAhead, timeBehind, ...stops, ...years.flatMap(({ bar, text }) => [bar, text]),
      svg("g", { class: "atlas-time__thumb" }, thumb, thumbNumber), month);
    const playText = element("span", { text: "Play" });
    const playSign = svg("svg", { class: "atlas-play__sign", viewBox: "0 0 12 12", "aria-hidden": "true" }, svg("path", { d: "M2 1L11 6L2 11Z" }));
    const play = element("button", { class: "button button-dark atlas-play", type: "button" }, playSign, playText);
    const ruled = element("div", { class: "atlas-time__scale" }, slider, ruler);
    const live = element("p", { class: "visually-hidden", "aria-live": "polite" });

    const monthOf = (port) => monthName(monthNumber(ports[port].date));

    function describe() {
      const port = Math.floor(place);
      if (port === place) return `${ports[port].name}, ${monthOf(port)}, port ${port + 1} of ${ports.length}`;
      return `Sailing from ${ports[port].name} to ${ports[port + 1].name}, ${monthName(Math.floor(timeAt(times, place)))}`;
    }

    // The point of the route at or just behind the ship.
    function behindShip() {
      const n = Math.min(Math.floor(place), last - 1);
      return track[n].findLast((point) => point.part <= place - n);
    }

    // Pixels on the map from the ship to a port.
    const gapTo = (port) => Math.hypot(ports[port].at[0] * map.k - at.x, ports[port].at[1] * map.k - at.y);

    function show(next, date) {
      place = clamp(next, 0, last);
      // Rounds up only. A fast screen moves the ship by less than this per frame,
      // and rounding down would hold it in port.
      if (Math.ceil(place) - place < 0.002) place = Math.ceil(place);
      if (!map) return;
      const now = date ?? timeAt(times, place);
      const port = Math.floor(place);
      const n = Math.min(port, last - 1);
      const { path, x, y } = sail(track[n], place - n);
      leg.setAttribute("d", path);

      // At a port the ship rises above the number, so both can be read.
      at = { x: x * map.k, y: y * map.k };
      at.rise = clamp(1 - Math.min(gapTo(n), gapTo(n + 1)) / 30, 0, 1) * (map.badge + 7);
      const facing = track[n].at(-1).flat > track[n][0].flat ? 1 : -1;
      ship.style.transform = `translate(${at.x.toFixed(2)}px, ${(at.y - at.rise).toFixed(2)}px) scaleX(${facing})`;

      const mark = scale.x(now);
      timeBehind.setAttribute("x2", mark);
      thumb.setAttribute("cx", mark);
      thumbNumber.setAttribute("x", mark);
      month.setAttribute("x", clamp(mark, 48, scale.width - 48));
      write(month, monthName(Math.floor(now)));

      if (port !== shown) {
        shown = port;
        behind.setAttribute("d", whole.slice(0, port).join(""));
        marks.forEach(({ node }, i) => (i <= port ? reached : waiting).append(node));
        stops.forEach((stop, i) => stop.classList.toggle("is-reached", i <= port));
        portName.textContent = ports[port].name;
        portDate.textContent = `${monthOf(port)}, port ${port + 1} of ${ports.length}`;
        thumbNumber.textContent = port + 1;
        slider.value = port + 1;
      }
      if (port === last) write(nextLeg, `Home, after ${count(total)} km`);
      else {
        const { km } = legs[port];
        const { name } = ports[port + 1];
        write(nextLeg, port === place ? `Next, ${name}, ${count(Math.round(km))} km away` : `Sailing to ${name}, ${count(Math.round(km * (place - port)))} of ${count(Math.round(km))} km`);
      }
      if (!loop.running) slider.setAttribute("aria-valuetext", describe());

      // On a phone the map is wider than its frame. The frame keeps the ship in
      // the middle, or only keeps it in sight while a finger holds it.
      if (map.width > map.view) {
        const margin = grab ? 60 : map.view / 2;
        frame.scrollLeft = clamp(frame.scrollLeft, at.x - map.view + margin, at.x - margin);
      }
    }

    function layout() {
      const width = board.clientWidth;
      const wide = ruled.clientWidth;
      if (!width || !wide) return;
      const k = width / mapWidth;
      const dated = width >= 1180;
      const badge = dated ? 9 : 8.5;
      map = { k, width, badge, view: frame.clientWidth };
      overlay.setAttribute("viewBox", `0 0 ${width} ${mapHeight * k}`);
      lines.setAttribute("transform", `scale(${k})`);
      marks.forEach(({ node, label, date, badge: circle }, i) => {
        const side = ports[i].sides[dated ? 0 : 1];
        // A name above its port may not run over the edge of the map.
        const over = side === "top" ? Math.max(0, ports[i].at[0] * k + label.getComputedTextLength() / 2 + 6 - width) : 0;
        const x = { left: -badge - 4, right: badge + 4, top: -over }[side];
        const anchor = { left: "end", right: "start", top: "middle" }[side];
        node.setAttribute("transform", `translate(${ports[i].at[0] * k} ${ports[i].at[1] * k})`);
        circle.setAttribute("r", badge);
        set(label, { x, y: side === "top" ? -badge - 5 : dated ? -2 : 4.5, "text-anchor": anchor });
        set(date, { x, y: 11, "text-anchor": anchor, visibility: dated ? "visible" : "hidden" });
      });

      const inset = 12;
      const perMonth = (wide - 2 * inset) / (to - from);
      scale = { width: wide, x: (t) => inset + (t - from) * perMonth, time: (x) => clamp(from + (x - inset) / perMonth, from, to) };
      ruler.setAttribute("viewBox", `0 0 ${wide} 72`);
      set(timeAhead, { x1: inset, x2: wide - inset, y1: 32, y2: 32 });
      set(timeBehind, { x1: inset, y1: 32, y2: 32 });
      stops.forEach((stop, i) => set(stop, { cx: scale.x(times[i]), cy: 32, r: 3.5 }));
      years.forEach(({ year, bar, text }) => {
        const a = scale.x(Math.max(from, year * 12));
        const b = scale.x(Math.min(to, year * 12 + 12));
        set(bar, { x: a, width: b - a, y: 48, height: 5 });
        set(text, { x: (a + b) / 2, y: 68, visibility: b - a > 30 ? "visible" : "hidden" });
      });
      set(thumb, { cy: 32, r: 11 });
      set(thumbNumber, { y: 32 });
      set(month, { y: 13 });
      show(place);
    }

    // Playing. A leg takes longer when it is a longer way or a longer time, but
    // never so long that a quiet year feels like a stop.
    const seconds = legs.map(({ km }, i) => clamp(0.5 * Math.sqrt(times[i + 1] - times[i]) + km / 7000, 0.8, 2.4));
    let playing = false;
    let wait = 0;
    let glide = null;

    const loop = Site.loop(host, (delta) => {
      if (glide) {
        glide.done = Math.min(1, glide.done + delta / glide.seconds);
        show(glide.from + (glide.to - glide.from) * (1 - (1 - glide.done) ** 3));
        if (glide.done === 1) arrive();
        return Boolean(glide);
      }
      wait -= delta;
      if (wait > 0) return true;
      const port = Math.floor(place);
      show(Math.min(port + 1, place + (Site.still() ? 1 : delta / seconds[port])));
      if (place === Math.floor(place)) wait = Site.still() ? 1.2 : 0.3;
      if (place === last) arrive();
      return playing;
    });

    function setPlaying(on) {
      playing = on;
      glide = null;
      write(playText, on ? "Pause" : "Play");
      playSign.firstChild.setAttribute("d", on ? "M2 1H5V11H2ZM7 1H10V11H7Z" : "M2 1L11 6L2 11Z");
      if (on) loop.start();
      else loop.stop();
    }

    // A screen reader hears where the ship is once it stops, not all the way.
    function arrive() {
      setPlaying(false);
      slider.setAttribute("aria-valuetext", describe());
      write(live, describe());
    }

    function go(to) {
      setPlaying(false);
      if (Site.still() || to === place) {
        show(to);
        arrive();
        return;
      }
      glide = { from: place, to, done: 0, seconds: clamp(0.5 + Math.abs(to - place) * 0.12, 0.6, 1.8) };
      loop.start();
    }

    play.addEventListener("click", () => {
      if (playing) return arrive();
      if (place === last) show(0);
      wait = 0;
      return setPlaying(true);
    });

    slider.addEventListener("input", () => {
      setPlaying(false);
      show(slider.value - 1);
    });
    slider.addEventListener("keydown", (event) => {
      // Back from the open sea means back to the last port.
      if (place % 1 === 0 || !["ArrowLeft", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      setPlaying(false);
      show(Math.floor(place));
    });
    overlay.addEventListener("click", (event) => {
      const port = event.target.closest("[data-port]");
      if (port) go(Number(port.dataset.port));
    });

    // The scale can be taken anywhere along its length. A finger has to tap or
    // go sideways, so that it can still scroll the page.
    let press = null;
    function steer(event) {
      const date = scale.time(Site.point(event, ruled).x);
      setPlaying(false);
      show(placeAt(times, date), date);
    }
    ruled.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      ruled.setPointerCapture(event.pointerId);
      press = { x: event.clientX, sideways: event.pointerType === "mouse" };
      if (press.sideways) steer(event);
    });
    ruled.addEventListener("pointermove", (event) => {
      if (!press) return;
      press.sideways ||= Math.abs(event.clientX - press.x) > 10;
      if (press.sideways) steer(event);
    });
    ruled.addEventListener("pointerup", (event) => {
      if (!press) return;
      press = null;
      steer(event);
      // Letting go close to a port brings the ship in.
      const port = Math.round(place);
      if (Math.abs(scale.x(times[port]) - Site.point(event, ruled).x) < 8) go(port);
    });
    ruled.addEventListener("pointercancel", () => { press = null; });
    // The arrow keys carry on from where the mouse left the ship.
    ruled.addEventListener("mousedown", (event) => {
      event.preventDefault();
      slider.focus({ preventScroll: true });
    });

    // The ship can be dragged along its route. When it leaves one edge of the
    // map it returns on the other, away from the hand, so the hold ends there.
    ship.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      event.preventDefault();
      setPlaying(false);
      const { x, y } = Site.point(event, board);
      grab = { x, y, dx: x - at.x, dy: y - at.y, rise: at.rise };
      ship.setPointerCapture(event.pointerId);
    });
    ship.addEventListener("pointermove", (event) => {
      if (!grab) return;
      const { x, y } = Site.point(event, board);
      // In port the ship is drawn above its true spot. The hand held the drawing,
      // so that difference fades out on the way.
      const sunk = grab.rise * Math.min(1, Math.hypot(x - grab.x, y - grab.y) / 60);
      const here = behindShip();
      const across = here.flat - here.x;
      show(follow(track, place, [(x - grab.dx) / map.k + across, (y - grab.dy - sunk) / map.k], 1200));
      const there = behindShip();
      if (Math.abs(there.flat - there.x - across) > 1) ship.releasePointerCapture(event.pointerId);
    });
    ship.addEventListener("lostpointercapture", () => {
      grab = null;
      const port = Math.round(place);
      if (gapTo(port) < 14) go(port);
    });

    host.prepend(frame, play, log, ruled, live);
    // The words for the first port come first, because they change the height.
    layout();
    new ResizeObserver(layout).observe(board);
    new ResizeObserver(layout).observe(ruled);
  });
})();

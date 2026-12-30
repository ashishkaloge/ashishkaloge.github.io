// A cut in the ground with a drill hole through my work. Ground level is the day
// the log was drawn, and one month is one metre of depth. The layers, dates and
// N values are read from the page, so every fact lives in the HTML only.
(function () {
  "use strict";

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const daysIn = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
  const isMonth = (date) => date.length === 7;

  // A date as one running count of months. A day adds its share of its own
  // month, so every month is one metre thick, with 28 days or with 31.
  function monthsAt(date) {
    const [year, month, day = 1] = date.split("-").map(Number);
    return year * 12 + month - 1 + (day - 1) / daysIn(year, month);
  }

  function depthOf(date, ground) {
    return monthsAt(ground) - monthsAt(date);
  }

  function dateAt(depth, ground) {
    // The small push keeps midnight on its own day after rounding.
    const count = monthsAt(ground) - depth + 1e-9;
    const whole = Math.floor(count);
    const year = Math.floor(whole / 12);
    const month = (whole % 12) + 1;
    const day = Math.floor((count - whole) * daysIn(year, month)) + 1;
    return [year, month, day].map((part) => String(part).padStart(2, "0")).join("-");
  }

  function nextMonth(month) {
    const count = monthsAt(month) + 1;
    return `${Math.floor(count / 12)}-${String((count % 12) + 1).padStart(2, "0")}`;
  }

  // The depth a datetime covers. "2026-10" is a whole month, and
  // "2026-10-08" is one point. Nothing lies above the ground.
  function reach(date, ground) {
    const bottom = depthOf(date, ground);
    const top = isMonth(date) ? depthOf(nextMonth(date), ground) : bottom;
    return { top: Math.max(0, top), bottom };
  }

  // Each period is its list of datetimes, oldest first. A layer without dates
  // is rock. It starts where the log ends and has no known bottom.
  function layersOf(periods, ground) {
    let last = 0;
    return periods.map((dates) => {
      if (!dates.length) return { top: last, bottom: null };
      last = reach(dates[0], ground).bottom;
      return { top: reach(dates.at(-1), ground).top, bottom: last };
    });
  }

  // Every month the hole goes through, from the ground down.
  function monthsDown(ground, depth) {
    const months = [];
    let top = 0;
    while (top < depth) {
      const month = dateAt(top + 1e-6, ground).slice(0, 7);
      const bottom = Math.min(depth, depthOf(month, ground));
      months.push({ month, top, bottom });
      top = bottom;
    }
    return months;
  }

  const middle = ({ top, bottom }) => (top + bottom) / 2;

  // Where the arrow keys stop. At every date of the log, in the middle of a month
  // without one, and at last in the rock. The first day of a month is its lower end.
  function stopsOf(events, months, end) {
    const inside = ({ top, bottom }, depth) => depth <= bottom + 1e-9 && (depth > top + 1e-9 || !top);
    const empty = months.filter((month) => !events.some((event) => inside(month, middle(event))));
    return [...events, ...empty].map(middle).sort((a, b) => a - b).concat(end);
  }

  // How far a depth is from a date. A whole month steps back when an exact date
  // of the same days is there too.
  function away({ top, bottom }, depth) {
    return Math.max(top - depth, depth - bottom, 0) + (bottom > top ? 0.05 : 0);
  }

  function nearest(events, depth) {
    return events.reduce((best, event) => (best && away(best, depth) <= away(event, depth) ? best : event), null);
  }

  // Where the sampler waits in a layer. If the layer has words of its own, that is
  // the middle of its longest stretch without a date, because they speak of all of it.
  function restOf({ top, bottom, events, words }, stops) {
    if (bottom === null) return stops.at(-1);
    if (!words) return middle(nearest(events, (top + bottom) / 2));
    const edges = [top, ...events.map(middle), bottom];
    const gaps = edges.slice(1).map((edge, i) => ({ long: edge - edges[i], at: (edge + edges[i]) / 2 }));
    const { at } = gaps.reduce((best, gap) => (gap.long > best.long ? gap : best));
    const free = stops.filter((stop) => stop > top && stop < bottom && !events.some((event) => middle(event) === stop));
    return free.reduce((best, stop) => (Math.abs(stop - at) < Math.abs(best - at) ? stop : best));
  }

  // The speed that brings the sampler softly to its goal. Heavy steel on a rope
  // starts and stops slowly, but a long way must not take long.
  function approach(way, haste) {
    return Math.sign(way) * haste * Math.min(19, Math.sqrt(2 * 26 * Math.abs(way)));
  }

  // Its speed one frame later. A hand can throw the sampler, but it never runs
  // past its goal, so it cannot shoot through the rock or out of the hole.
  function pace(way, speed, seconds, haste = 1) {
    const next = speed + (approach(way, haste) - speed) * (1 - Math.exp(-seconds * 14));
    const most = (way * (1 - Math.exp(-seconds * 20))) / seconds;
    return next * way >= 0 && Math.abs(next) > Math.abs(most) ? most : next;
  }

  const sayMonth = (date) => `${MONTHS[date.slice(5, 7) - 1]} ${date.slice(0, 4)}`;
  const sayDate = (date) => `${Number(date.slice(8))} ${sayMonth(date)}`;
  const sayDepth = (depth) => `${depth.toFixed(2)} m`;
  const sayValue = (n) => (n === undefined ? "No value" : `${n} ${n === 1 ? "commit" : "commits"}`);

  const SHADER = `
    uniform sampler2D plate, shut, tool, skin, rake;
    uniform vec4 u_cut, u_strip, u_cell, u_tube;
    uniform vec2 u_zero;
    uniform float u_metre, u_fine, u_anvil, u_ring, u_period, u_tip, u_drilled, u_blow, u_lamp;
    const vec3 WARM = vec3(1., .73, .44);
    vec3 light(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
    vec3 dark(vec3 c) { return pow(max(c, 0.), vec3(1. / 2.2)); }

    // One of the five pictures of the steel, at a place in metres.
    vec4 cell(float n, vec2 m, float lod) {
      vec2 at = vec2((m.x - u_cell.x) / (u_cell.y - u_cell.x), (u_cell.w - m.y) / (u_cell.w - u_cell.z));
      vec2 in_ = step(vec2(0), at) * step(at, vec2(1));
      return textureLod(tool, vec2((clamp(at.x, .02, .98) + n) / 5., at.y), lod) * in_.x * in_.y;
    }
    // The sampler and above it one length of rod after the other.
    vec4 steel(float n, vec2 m, float lod) {
      float more = step(u_cell.w, m.y);
      return cell(n + more, vec2(m.x, mix(m.y, u_cell.z + mod(m.y - u_cell.w, u_period), more)), lod);
    }

    vec4 scene(vec2 p) {
      vec2 q = p - u_cut.xy, at = q / u_cut.zw;
      vec2 m = (q - u_zero) / u_metre; // metres right of the hole and below the grass
      vec2 s = (q - u_strip.xy) / u_strip.zw;
      float lod = max(0., log2(fwidth(p.x) * u_fine));
      // All pictures are read before the first branch, or their edges would show a line.
      vec4 land = texture(plate, at, -.6);
      // By night the strip has two halves, as it stands there and in the light of a lamp above.
      vec2 half_ = vec2(u_night > .5 ? .5 : 1., 1.), t = clamp(s, vec2(.02, 0.), vec2(.98, 1.));
      vec3 old = texture(shut, t * half_, -.4).rgb;
      vec3 core = texture(shut, (t + vec2(u_night, 0.)) * half_, -.6).rgb;
      vec3 skin_ = light(texture(skin, at).rgb), from = light(texture(rake, at).rgb);

      // The ground that the drill has not reached is still whole.
      float whole = smoothstep(u_drilled - .1, u_drilled + .1, m.y + (noise(q * .13) - .5) * .5);
      whole *= smoothstep(0., .1, s.x) * smoothstep(1., .9, s.x) * smoothstep(-.02, .06, m.y) * step(s.y, 1.);
      land = mix(land, vec4(old, 1.), whole);

      vec2 up = vec2(m.x, u_tip - m.y); // metres above the point of the shoe
      bool near = m.x > u_cell.x && m.x < u_cell.y;
      if (near) land.rgb *= 1. - steel(2., up, lod).a * smoothstep(0., .15, m.y);

      if (u_night > .5) {
        // The lamp on the sampler. The colour of the soil, and its relief in a light from above, beside or below.
        vec2 way = m - vec2(0., u_tip - u_ring);
        float far = dot(way, way), down = way.y / sqrt(far + .5);
        float shine = mix(from.g, down > 0. ? from.r : from.b, abs(down));
        vec3 lit = skin_ / max(.02, dot(skin_, vec3(.21, .72, .07))) * shine;
        lit = mix(lit, light(core), whole);
        land.rgb = dark(light(land.rgb) + WARM * lit * land.a * u_lamp * 2.7 / (1. + far * .2 + far * far * .006));
      }

      if (near) {
        if (m.y > -u_anvil) {
          vec4 pipe = steel(0., up, lod);
          // The front of the sampler is open, and the soil it has cut out stands inside.
          vec2 w = vec2(up.x / u_tube.z, (up.y - u_tube.x) / (u_tube.y - u_tube.x));
          float side = sqrt(max(0., 1. - w.x * w.x)), sun = clamp(.62 * side - .5 * w.x + .3, 0., 1.3);
          core = u_night > .5 ? dark(light(core) * WARM * side * u_lamp * 1.6) : core * sun;
          pipe = mix(pipe, vec4(core * mix(1., smoothstep(1.1, .8, w.y), .5), 1.), smoothstep(1., .9, abs(w.x)) * smoothstep(0., .03, w.y) * smoothstep(1., .97, w.y));
          land = over(pipe, land);
        }
        land = over(cell(4., vec2(m.x, -m.y - u_blow), lod), land);
      }
      return land * step(0., at.x) * step(at.x, 1.) * step(0., at.y) * step(at.y, 1.);
    }`;

  // ---------- the page ----------

  function read(section) {
    const ground = section.querySelector("[data-ground]").dateTime;
    const layers = [...section.querySelectorAll(".ground__layer")].map((node) => ({
      node,
      soil: node.querySelector(".ground__soil").textContent,
      title: node.querySelector(".heading").textContent,
      words: node.querySelector(".heading + p"),
      period: [...node.querySelectorAll("[data-period] time")].map((time) => time.dateTime),
      events: [...node.querySelectorAll(".ground__dates time")].map((time) => ({ node: time.closest("div"), ...reach(time.dateTime, ground) })),
    }));
    layersOf(layers.map((layer) => layer.period), ground).forEach((layer, i) => Object.assign(layers[i], layer));
    const values = new Map([...section.querySelectorAll("[data-n]")].map((cell) => [cell.closest("tr").querySelector("time").dateTime, Number(cell.textContent)]));
    const rock = layers.at(-1).top;
    const months = monthsDown(ground, rock).map((row) => ({ ...row, n: values.get(row.month) }));
    return { ground, layers, months, rock };
  }

  // The columns of the log beside the cut. They repeat what the page says in
  // words, so they are hidden from screen readers. The names and the sampler are not.
  function draw({ layers, months, rock }) {
    const { element } = window.Site;
    const at = (top, bottom = top) => `--at:${top.toFixed(4)};--thick:${(bottom - top).toFixed(4)}`;
    const column = (name, ...children) => element("div", { class: `ground__${name}` }, ...children);
    const most = Math.max(...months.map(({ n = 0 }) => n));
    const first = months.findIndex(({ n }) => n === undefined);

    const rows = months.map(({ month, top, bottom, n }, i) => element("div", { class: "ground__month", style: at(top, bottom) },
      element("span", { text: month.endsWith("-12") && i ? `Dec ${month.slice(0, 4)}` : sayMonth(month).slice(0, 3) }),
      n === undefined ? (i === first ? element("i", { text: "no value" }) : null) : element("b", { style: `--share:${(n / most).toFixed(4)}`, text: n })));
    const events = layers.flatMap((layer) => layer.events);
    events.forEach((event) => {
      event.mark = element("i", { class: event.top === event.bottom ? "ground__sample" : "ground__sample ground__sample--month", style: at(event.top, event.bottom) });
    });
    const numbers = [
      ...[5, 10, 15, 20].map((depth) => ({ depth, node: element("span", { style: at(depth), text: depth }) })),
      ...layers.map(({ top }) => ({ depth: top, node: element("b", { style: at(top), text: top.toFixed(2) }) })),
    ];
    const here = element("strong");
    const heads = element("p", { style: at(rock) }, ...["N value", "Samples", "m"].map((text) => element("span", { text })));
    const sheet = element("div", { class: "ground__log", "aria-hidden": "true" },
      column("months", ...rows), column("samples", ...events.map(({ mark }) => mark)), column("scale", ...numbers.map(({ node }) => node), here), heads);

    layers.forEach((layer) => {
      const bottom = layer.bottom ?? layer.top + 1.6;
      layer.link = element("a", { href: `#${layer.node.id}`, style: at((layer.top + bottom) / 2) }, element("small", { text: layer.soil }), " ", element("span", { text: layer.title }));
    });
    const names = element("nav", { class: "ground__names", "aria-label": "Layers of the ground" }, ...layers.map(({ link }) => link));

    const slider = element("input", { type: "range", min: 0, step: 1, "aria-label": "Depth of the sampler", "aria-orientation": "vertical" });
    const hint = element("span", { class: "ground__pull", "aria-hidden": "true", text: "Drag the sampler" });
    const sampler = element("div", { class: "ground__sampler" }, slider, hint);
    const cut = element("div", { class: "ground__cut" }, sheet, names, sampler);

    const [date, depth, value] = [element("dd"), element("dd"), element("dd")];
    const reading = element("dl", { class: "ground__reading", "aria-hidden": "true" },
      element("div", {}, element("dt", { text: "Date" }), date),
      element("div", {}, element("dt", { text: "Depth" }), depth),
      element("div", {}, element("dt", { text: "N value" }), value));
    return { cut, sheet, rows, numbers, here, sampler, slider, hint, reading, date, depth, value, rock };
  }

  function mount(host) {
    const { data, scene, still } = window.Site;
    const section = host.closest("section");
    const plain = () => {
      section.classList.add("is-plain");
      return false;
    };
    // The one screen version needs this rule, and older browsers keep the readable log.
    if (!window.matchMedia("(scripting: enabled)").matches) return plain();

    const log = read(section);
    const steps = [...section.querySelectorAll("[data-ground-step]")];
    const parts = draw(log);
    const { cut, sampler, slider, hint } = parts;
    host.append(cut);
    steps.at(-1).after(parts.reading);

    // In the tall picture the sampler is drawn larger, so a phone shows that one on its side too.
    const phone = Math.min(window.screen.width, window.screen.height) < 480;
    const drawing = (name) => (phone ? "tall" : name);
    const pictures = Object.fromEntries(Object.keys(data.ground).map((view) => {
      const name = drawing(view);
      const at = data.ground[name];
      return [view, {
        size: [1, 1],
        focus: [0, 0],
        images: { plate: `${name}-{light}{size}.webp`, shut: `${name}-shut-{light}.webp`, tool: `${name}-tool-{light}.webp`, skin: `${name}-skin-{light}.webp`, rake: `${name}-rake-{light}.webp` },
        data: {
          cut: [0, 0, ...at.size], strip: at.shut, zero: [at.hole, at.air], metre: at.metre, fine: at.tool.fine, anvil: at.tool.anvil, ring: at.tool.ring, period: at.tool.period,
          cell: [at.tool.left, at.tool.right, at.tool.low, at.tool.high], tube: [...at.tool.window, at.tool.core, 0],
        },
      }];
    }));

    // The picture is as large as the section, and the cut lies in it where the page
    // wants it. So the metres of the picture and those of the log are always the same.
    let metre = 0;
    let place = data.ground.wide;
    function measure() {
      const name = host.clientWidth < host.clientHeight ? "tall" : "wide";
      place = data.ground[drawing(name)];
      for (const part of ["hole", "leg"]) section.style.setProperty(`--${part}`, ((place[part] - place.left) / place.metre).toFixed(3));
      section.style.setProperty("--span", ((place.size[0] - place.left) / place.metre).toFixed(3));
      const [box, area] = [host.getBoundingClientRect(), cut.getBoundingClientRect()];
      if (!box.width || !area.height) return;
      const scale = area.height / place.size[1];
      metre = scale * place.metre;
      pictures[name].size = [box.width / scale, box.height / scale];
      pictures[name].data.cut = [(area.left - box.left) / scale - place.left, (area.top - box.top) / scale, ...place.size];
    }
    measure();
    // This one has to look before the scene does, and observers run in their order.
    new ResizeObserver(() => {
      measure();
      if (live?.view) set();
    }).observe(host);

    const values = { tip: 0, drilled: 99, blow: 0, lamp: 1 };
    const live = scene(host, { views: pictures, shader: SHADER, values, tick, ready: begin });
    if (!live) {
      cut.remove();
      parts.reading.remove();
      return plain();
    }

    const end = log.rock + place.tool.rock;
    const events = log.layers.flatMap((layer) => layer.events);
    const stops = stopsOf(events, log.months, end);
    log.layers.forEach((layer) => { layer.rest = restOf(layer, stops); });
    slider.max = stops.length - 1;

    const layerAt = (depth) => log.layers.findLast((layer) => depth >= layer.top - 1e-6 && (layer.bottom === null ? depth > layer.top + 0.05 : true)) ?? log.layers[0];
    const layerOf = (hash) => log.layers.find((layer) => `#${layer.node.id}` === hash);

    let shown = layerOf(location.hash) ?? log.layers[0];
    let depth = shown.rest;
    let goal = depth;
    let speed = 0;
    let held = null;
    let story = null;
    let beat = 0;
    let act = null; // the introduction, as a list of depths to visit

    // ---------- what the page says ----------

    function tell(layer, at) {
      if (layer !== story) {
        story?.events.forEach(({ node, mark }) => [node, mark].forEach((item) => item.removeAttribute("data-near")));
        steps.forEach((button) => button.setAttribute("aria-disabled", String(!log.layers[log.layers.indexOf(layer) + Number(button.dataset.groundStep)])));
        log.layers.forEach((item) => {
          item.node.toggleAttribute("data-active", item === layer);
          if (item === layer) item.link.setAttribute("aria-current", "true");
          else item.link.removeAttribute("aria-current");
        });
        story = layer;
      }
      const near = nearest(layer.events, at);
      const words = layer.words && { top: layer.rest, bottom: layer.rest };
      const spoken = words && (!near || away(words, at) < away(near, at));
      layer.events.forEach((event) => {
        event.node.toggleAttribute("data-near", event === near);
        event.node.toggleAttribute("data-here", event === near && !spoken);
        event.mark.toggleAttribute("data-near", event === near);
      });
      layer.words?.toggleAttribute("data-here", Boolean(spoken));
    }

    function set() {
      const { tool } = place;
      const inRock = depth > log.rock + 0.05;
      const read = Math.min(depth, log.rock);
      const date = dateAt(read, log.ground);
      const month = inRock ? -1 : log.months.findIndex((row) => date.startsWith(row.month));
      values.tip = depth + tool.read;
      parts.rows.forEach((row, i) => row.toggleAttribute("data-near", i === month));
      parts.date.textContent = inRock ? "No date" : sayDate(date).replace(/(?<=[A-Z][a-z]{2})[a-z]+/, "");
      parts.depth.textContent = sayDepth(read);
      parts.value.textContent = log.months[month]?.n ?? "None";
      parts.here.textContent = read.toFixed(2);
      parts.here.style.setProperty("--at", read.toFixed(4));
      parts.numbers.forEach((number) => { number.node.toggleAttribute("data-under", Math.abs(number.depth - read) * metre < 13); });
      sampler.style.setProperty("--at", depth.toFixed(4));
    }

    function name(at) {
      const index = stops.reduce((best, stop, i) => (Math.abs(stop - at) < Math.abs(stops[best] - at) ? i : best), 0);
      const layer = layerAt(at);
      const row = log.months.find(({ top, bottom }) => at >= top && at <= bottom);
      slider.value = index;
      slider.setAttribute("aria-valuetext", layer.bottom === null ? `Rock, ${sayDepth(log.rock)}, ${layer.title}` : `${sayDate(dateAt(at, log.ground))}, ${sayDepth(at)}, ${layer.soil}, ${sayValue(row?.n)}`);
    }

    // ---------- movement ----------

    function tick(seconds) {
      if (!seconds) return true;
      if (still()) {
        if (held) goal = held.goal;
        depth = goal;
        speed = values.blow = 0;
        values.drilled = place.tool.end;
        act = null;
        set();
        return Boolean(held);
      }
      if (act) {
        if (act.wait > 0) act.wait -= seconds;
        else if (Math.abs(act.way[0] - depth) < 0.02) {
          act.way.shift();
          act.wait = 0.18;
          if (!act.way.length) act = null;
        }
        if (act) goal = act.way[0];
      } else if (values.drilled < place.tool.end) values.drilled = Math.min(place.tool.end, values.drilled + seconds * 40);

      const before = depth;
      if (held) {
        depth += (held.goal - depth) * (1 - Math.exp(-seconds * 20));
        speed = (depth - before) / seconds;
      } else if (!act?.wait || act.wait <= 0) {
        speed = pace(goal - depth, speed, seconds, act ? 1.5 : 1);
        depth = Math.max(0, Math.min(end, depth + speed * seconds));
        if (Math.abs(goal - depth) < 0.01 && Math.abs(speed) < 0.6) {
          depth = goal;
          speed = 0;
        }
      }
      if (act) values.drilled = Math.max(values.drilled, Math.min(place.tool.end, depth + place.tool.read + 0.1));

      // While the sampler goes down, the hammer is pulled up and dropped again.
      const driving = speed > 0.4 && depth < end;
      if (driving || beat > 0) {
        beat += seconds * 3.4;
        if (beat >= 1) beat = driving ? beat % 1 : 0;
      }
      values.blow = 0.55 * (beat < 0.72 ? 0.5 - 0.5 * Math.cos((beat / 0.72) * Math.PI) : 1 - ((beat - 0.72) / 0.28) ** 2);

      if (act) mark(layerAt(depth));
      else if (held) tell(layerAt(depth), depth);
      set();
      return Boolean(act) || Boolean(held) || speed !== 0 || goal !== depth || beat > 0 || values.drilled < place.tool.end;
    }

    // During the introduction only the names follow the drill, and the story waits.
    function mark(layer) {
      log.layers.forEach((item) => item.link.toggleAttribute("data-lit", item === layer));
    }

    function begin() {
      if (still()) {
        values.drilled = place.tool.end;
        set();
        return;
      }
      if (!act && !held && depth === goal) {
        values.drilled = 0;
        act = { way: [end, goal], wait: 0.3 };
        depth = 0;
      }
      live.start();
    }

    function stopAct() {
      act = null;
      mark(null);
      hint.classList.add("is-gone");
    }

    function go(to, layer = layerAt(to)) {
      stopAct();
      closeNotes();
      goal = Math.max(0, Math.min(end, to));
      tell(layer, goal);
      name(goal);
      live.start();
    }

    // ---------- the hand ----------

    sampler.addEventListener("pointerdown", (event) => {
      if (event.button || held) return;
      event.preventDefault();
      event.stopPropagation();
      sampler.setPointerCapture(event.pointerId);
      slider.focus({ preventScroll: true, focusVisible: false });
      stopAct();
      closeNotes();
      held = { id: event.pointerId, y: event.clientY + window.scrollY, from: depth, goal: depth };
      section.classList.add("is-held");
      live.start();
    });
    sampler.addEventListener("pointermove", (event) => {
      if (event.pointerId !== held?.id) return;
      const to = held.from + (event.clientY + window.scrollY - held.y) / metre;
      held.goal = to > log.rock + 0.2 ? end : Math.max(0, Math.min(log.rock, to));
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      sampler.addEventListener(type, (event) => {
        if (event.pointerId !== held?.id) return;
        goal = held.goal;
        held = null;
        section.classList.remove("is-held");
        tell(layerAt(goal), goal);
        name(goal);
        live.start();
      });
    }

    cut.addEventListener("click", (event) => {
      if (event.target.closest(".ground__sampler")) return;
      const link = event.target.closest("a");
      const layer = link && log.layers.find((item) => item.link === link);
      if (layer) {
        event.preventDefault();
        history.replaceState(null, "", link.hash);
        go(layer.rest, layer);
        return;
      }
      const at = (event.clientY - cut.getBoundingClientRect().top) / metre - place.air / place.metre;
      if (at > 0) go(at > log.rock ? end : at);
    });

    slider.addEventListener("keydown", (event) => {
      const now = Number(slider.value);
      const next = { ArrowDown: now + 1, ArrowRight: now + 1, ArrowUp: now - 1, ArrowLeft: now - 1, PageDown: now + 4, PageUp: now - 4, Home: 0, End: stops.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      // A drag leaves the focus ring off, so the first key brings it back.
      if (!slider.matches(":focus-visible")) {
        slider.blur();
        slider.focus({ preventScroll: true, focusVisible: true });
      }
      go(stops[Math.max(0, Math.min(stops.length - 1, next))]);
    });
    slider.addEventListener("input", () => go(stops[Number(slider.value)]));

    const status = section.querySelector("[data-ground-status]");
    steps.forEach((button) => button.addEventListener("click", () => {
      const index = log.layers.indexOf(story) + Number(button.dataset.groundStep);
      const layer = log.layers[Math.max(0, Math.min(log.layers.length - 1, index))];
      go(layer.rest, layer);
      status.textContent = `Layer ${log.layers.indexOf(layer) + 1} of ${log.layers.length}, ${layer.soil}. ${layer.title}.`;
    }));

    const more = section.querySelector("[data-ground-notes]");
    const labels = [more.textContent, "Back to the layers"];
    function closeNotes(open = false) {
      section.classList.toggle("is-reading", open);
      more.textContent = labels[Number(open)];
      more.setAttribute("aria-expanded", String(open));
    }
    more.addEventListener("click", () => closeNotes(!section.classList.contains("is-reading")));

    window.addEventListener("hashchange", () => {
      const layer = layerOf(location.hash);
      if (layer) go(layer.rest, layer);
    });

    tell(shown, goal);
    name(goal);
    set();
    return true;
  }

  if (typeof window !== "undefined") window.Site.figure("ground", mount);
  if (typeof module !== "undefined") module.exports = { away, dateAt, depthOf, layersOf, monthsDown, nearest, pace, reach, restOf, sayDate, stopsOf };
})();

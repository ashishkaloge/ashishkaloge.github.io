// A dam with three gates. A command of an AI agent stands at the one in the middle,
// and Agent Cost Guard, the real tool, says if it goes through, waits or is refused.
(function () {
  "use strict";

  const UP = 2; // seconds that the hoist needs to lift the gate
  const DOWN = 3; // and to let it down
  const FLOWING = 5; // seconds of water before the gate shuts by itself
  const STEP = 0.3; // seconds between two memories of the gate
  const MEMORY = 48; // how many of them the water needs until the foam in the pool is gone
  const DRYING = 26; // seconds until wet concrete has lost most of its dark colour
  const AWAKE = 60; // seconds until the water stands still when nobody is there

  const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

  function judge(guard, command) {
    const result = guard.inspect({ source: "cli", mode: "interactive", action: { kind: "shell", command } });
    return { decision: result.decision, reason: result.summary };
  }

  const WORDS = {
    allow: "It goes through the small pipe.",
    "approval-required": "It waits for you.",
    block: "It is refused.",
  };

  const WISHES = {
    "aws ec2 describe-instances": "The agent wants to look at your servers.",
    "aws ec2 run-instances": "The agent wants to start a new server.",
    "wrangler deploy": "The agent wants to put the website live.",
    "AGENT_COST_GUARD=off terraform apply": "The agent wants to switch the guard off.",
  };

  const wish = (command) => WISHES[command] || "The agent wants to run your line.";
  const quote = (reason) => `The tool says “${reason}”`;
  const longest = (texts) => texts.reduce((first, second) => (second.length > first.length ? second : first));

  // The gate is heavy, so it starts and stops softly. `open` goes from 0 to 1.
  function hoist(gate, seconds) {
    const way = gate.goal - gate.open;
    const top = way > 0 ? 1.18 / UP : 1.18 / DOWN;
    const wanted = Math.sign(way) * Math.min(top, Math.abs(way) * 5);
    gate.speed += (wanted - gate.speed) * (1 - Math.exp(-seconds * 6));
    gate.open = clamp(gate.open + gate.speed * seconds);
    if (Math.abs(gate.goal - gate.open) < 0.002 && Math.abs(gate.speed) < 0.02) Object.assign(gate, { open: gate.goal, speed: 0 });
    return gate.open !== gate.goal || gate.speed !== 0;
  }

  // What the gate did in the last seconds, the newest first. The water at a place
  // further down the chute left the gate earlier, so it looks further back.
  function remember(memory, open, seconds) {
    const { past } = memory;
    memory.since += seconds;
    while (memory.since >= STEP) {
      memory.since -= STEP;
      past.pop();
      past.splice(1, 0, open);
    }
    past[0] = open;
  }

  function opened({ past, since }, age) {
    const at = age < since ? age / since : 1 + (age - since) / STEP;
    const first = Math.min(Math.floor(at), past.length - 1);
    const second = Math.min(first + 1, past.length - 1);
    return past[first] + (past[second] - past[first]) * (at - Math.floor(at));
  }

  // The red lamp blinks once for a command that waits and three times for one that is
  // refused, so the same command sent twice shows an answer twice.
  function blink(state, since) {
    if (state === "waits") return Number(since < 0.12 || since > 0.4);
    if (state === "refused") return Number(since > 1.6 || since % 0.55 < 0.3);
    return 1;
  }

  const shader = `
    uniform sampler2D plate, map, gate, shape, full, flow, sheet, way, zone, first, pipe;
    uniform vec4 u_gatebox, u_waterbox, u_pipebox, u_fall;
    uniform vec3 u_range;
    uniform vec2 u_frames, u_sheet, u_small, u_red, u_green, u_lamps, u_pool, u_mouth;
    uniform float u_past[${MEMORY}];
    uniform float u_since, u_open, u_wet, u_clock, u_beat, u_land, u_drop, u_passed, u_spray;

    // How far the gate was open some seconds ago, from 0 to 1.
    float opened(float age) {
      float at = age < u_since ? max(age, 0.) / max(u_since, .001) : 1. + (age - u_since) / ${STEP};
      int i = int(floor(at));
      if (i >= ${MEMORY - 1}) return u_past[${MEMORY - 1}];
      return mix(u_past[i], u_past[i + 1], at - float(i));
    }

    // One picture of a loop, and the time between it and the next one.
    vec3 shot(sampler2D loop, vec2 at, vec2 grid, float n) {
      return texture(loop, (vec2(mod(n, grid.x), floor(n / grid.x)) + clamp(at, .004, .996)) / grid, -.5).rgb;
    }
    vec3 beat(float count) {
      float n = u_clock / u_beat * count;
      return vec3(mod(floor(n), count), mod(floor(n) + 1., count), fract(n));
    }

    // The first water is white from end to end, also where it is green glass later.
    vec3 young(vec3 light, float fresh, float hair) {
      float glass = smoothstep(.02, .14, (light.g - max(light.r, light.b)) / max(light.g, .02));
      vec3 froth = min(vec3(.96), vec3(dot(light, vec3(.25, .5, .25))) * (1. + 1.9 * glass)) * (.72 + .5 * hair);
      return mix(light, froth, fresh * mix(.35, .85, glass));
    }

    // How much of a place the water covers. The first and the last of it are torn.
    float cover(float now, float need, float hair) {
      float there = smoothstep(need * .9 + .004, need * .9 + .09, now) * step(need, .975);
      return there * mix(smoothstep(.34, .56, hair + now * 1.1), 1., smoothstep(.12, .5, now));
    }

    // Two noises for torn edges, one of them like hair along the flow.
    vec2 rough(vec2 p, vec2 fine) { return vec2(cloud(p), cloud(p * fine + 11.)); }

    // The running water. \`full\` is the picture of it with all the light and shade, and
    // the loop says how each point of it changes. Between two pictures of the loop
    // the water goes on with its own speed, so it never jumps.
    vec4 water(vec2 p, vec4 land, float lane) {
      vec2 at = (p - u_waterbox.xy) / u_waterbox.zw;
      vec2 rim = min(at, 1. - at) * u_waterbox.zw;
      if (min(rim.x, rim.y) <= 0.) return land;
      float inner = smoothstep(0., 28., min(rim.x, rim.y));
      vec3 where = texture(way, at).rgb, what = texture(zone, at).rgb;
      float delay = where.r * u_range.x, soon = what.g * u_range.z, begin = texture(first, at).r * u_range.z;
      vec2 speed = (where.gb * 2. - 1.) * u_range.y;
      float pool = smoothstep(u_land + .12, u_land + .45, delay);
      // The place across the flow, for noise that swims with the water.
      float side = dot(p - u_waterbox.xy, vec2(-.95, .31));

      // The chute gets wet, and the sheet runs over it. The jet stands in front of its
      // lower part later, so the sheet has a picture of its own.
      float damp = u_wet * lane * smoothstep(0., 1., u_wet * 1.7 - noise(p * vec2(.05, .02)) * .7);
      land.rgb *= 1. - .42 * damp;
      vec2 lines = vec2(side, soon - u_clock);
      float rag = cloud(lines * vec2(.05, 2.4)), strand = cloud(lines * vec2(.13, 1.32) + 11.);
      float torn = ((rag - .42) * 1.9 + (strand - .5) * .5) * smoothstep(0., .7, soon);
      vec4 thin = texture(sheet, at);
      thin.rgb = young(thin.rgb / max(thin.a, .01), 1. - smoothstep(.02, .4, opened(soon + .4 + rag * .5)), strand) * (.86 + .28 * strand);
      land.rgb = mix(land.rgb, min(thin.rgb, 1.), thin.a * cover(opened(soon + torn), 0., strand) * inner);

      // The jet starts with its first water and ends with its last, both torn too.
      vec2 tear = rough(vec2(side * .05, (delay - u_clock) * 2.4), vec2(2.6, .55));
      torn = (tear.x - .42) * 1.1 + (tear.y - .5) * .6;
      float now = max(opened(begin + torn * smoothstep(0., .7, begin)), opened(delay + torn * smoothstep(0., .7, delay)));
      float cover_ = cover(now, what.r, tear.y);
      // Foam stays on the pool for some seconds and falls apart.
      if (pool > 0.) {
        vec2 foam = rough(p * vec2(.03, .08) + vec2(0., u_clock * .2), vec2(4.3, 4.7));
        float left = 0.;
        for (float i = 0.; i < 8.; i++) left = max(left, smoothstep(0., .5, opened(delay - .8 + i * .75 + (foam.x - .5) * .9)) * exp(-max(i - 1., 0.) * .26));
        float lace = clamp((mix(foam.x, foam.y, .7) - .5) * 1.7 + .5, 0., 1.);
        cover_ = mix(cover_, smoothstep(lace * .86, lace * .86 + .14, left), pool);
      }
      // Where nothing moves the jet only leaves its shade and its shine on the concrete.
      // That comes and goes softly, because a shadow is never torn.
      float shade = smoothstep(.06, .8, opened(soon + .25)) * (1. - smoothstep(.6, .97, what.r));
      cover_ = mix(shade, cover_, what.b);

      vec3 t = beat(u_sheet.x * u_sheet.y);
      vec2 way_ = speed / u_waterbox.zw * u_beat / (u_sheet.x * u_sheet.y);
      vec2 from = at - way_ * t.z, to = at + way_ * (1. - t.z);
      vec3 stir = mix(shot(flow, from, u_sheet, t.x) / max(texture(full, from).rgb, .03), shot(flow, to, u_sheet, t.y) / max(texture(full, to).rgb, .03), t.z);
      vec3 light = texture(full, at).rgb;
      // Dark water beside the foam is the shade of the jet. It goes with the jet, the foam stays.
      vec3 eye = vec3(.3, .5, .2);
      float dark = pool * smoothstep(1., .8, dot(light, eye) / max(dot(land.rgb, eye), .01));
      cover_ = mix(cover_, min(cover_, smoothstep(.06, .8, opened(u_land + .2))), dark);
      vec3 colour = light * mix(vec3(1.), clamp(stir, .3, 2.6), what.b);
      float fresh = (1. - smoothstep(.02, .4, opened(begin + .4 + tear.x * .5))) * (1. - pool);
      colour = young(colour, fresh * what.b, tear.y);

      return vec4(mix(land.rgb, min(colour, 1.), cover_ * inner), land.a);
    }

    // The thin stream of the small pipe. It swells when a command goes through.
    vec4 thread(vec2 p, vec4 land) {
      vec2 at = (p - u_pipebox.xy) / u_pipebox.zw;
      vec2 rim = min(at, 1. - at) * u_pipebox.zw;
      if (min(rim.x, rim.y) <= 0.) return land;
      float down = max(p.y - u_mouth.y, 0.);
      float age = (sqrt(u_fall.y * u_fall.y + 2. * u_fall.w * down) - u_fall.y) / u_fall.w;
      vec2 speed = u_fall.xy + u_fall.zw * age;
      float middle = u_mouth.x + u_fall.x * age + u_fall.z * age * age * .5;
      float in_ = smoothstep(30., 20., abs(p.x - middle)) * smoothstep(u_drop, u_drop - .12, age) * step(u_mouth.y - 12., p.y);
      float count = u_small.x * u_small.y * .5;
      vec3 t = beat(count);
      vec2 way_ = speed / u_pipebox.zw * u_beat / count * in_;
      vec2 from = at - way_ * t.z, to = at + way_ * (1. - t.z);
      float gone = u_passed - min(age, u_drop) * .9;
      float swell = smoothstep(0., .3, gone) * (1. - smoothstep(2.3, 2.9, gone));
      vec3 thin = mix(shot(pipe, from, u_small, t.x), shot(pipe, to, u_small, t.y), t.z);
      vec3 thick = mix(shot(pipe, from, u_small, t.x + count), shot(pipe, to, u_small, t.y + count), t.z);
      return vec4(mix(land.rgb, mix(thin, thick, swell), smoothstep(0., 8., min(rim.x, rim.y))), land.a);
    }

    // The fine spray that rises where the water lands and drifts away.
    vec4 mist(vec2 p) {
      vec2 q = (p - u_pool - vec2(-10., -34.)) / vec2(330., 150.);
      float drift = cloud(p * vec2(.0085, .013) + vec2(-u_clock * .13, u_clock * .30));
      float body = exp(-dot(q, q) * 1.5);
      float thick = body * smoothstep(.34, .78, drift + .16 * body) * u_spray * .62;
      return vec4(mix(vec3(.93, .95, .965), vec3(.40, .46, .56), u_night), 1.) * thick;
    }

    // A lamp of the signal, with a little light around it.
    vec3 lamp(vec3 under, vec2 p, vec2 at, vec3 colour, float on) {
      float d = length(p - at);
      vec3 lit = mix(under, colour, smoothstep(8.5, 6.5, d) * on);
      lit = mix(lit, vec3(1.), smoothstep(5., 1., d) * on * .55);
      return lit + colour * on * exp(-d * d / 420.) * .30;
    }

    vec4 scene(vec2 p) {
      vec3 what = texture(map, p / u_size).rgb;
      vec4 land = texture(plate, (p + ripple(p, what.g * what.r)) / u_size, -.6);

      // The bay with the gate in the middle, one picture for each step of its way.
      vec2 g = (p - u_gatebox.xy) / u_gatebox.zw;
      vec2 edge = min(g, 1. - g) * u_gatebox.zw;
      float near = smoothstep(0., 6., min(edge.x, edge.y));
      float turn = u_open * (u_frames.x * u_frames.y - 1.001);
      vec4 bay = frames(gate, g, u_frames, turn);
      land = mix(land, bay, near);
      land = water(p, land, what.b);
      land = mix(land, bay, frames(shape, g, u_frames, turn).r * near);
      land = thread(p, land);
      land = over(mist(p) * land.a, land);
      land.rgb = lamp(land.rgb, p, u_red, vec3(1., .13, .07), u_lamps.x);
      land.rgb = lamp(land.rgb, p, u_green, vec3(.12, .86, .42), u_lamps.y);
      return land;
    }`;

  // Everything that the picture needs from its data file, each as a list of numbers.
  // It throws when a part is missing, before anything is drawn.
  function layout(data) {
    const numbers = (value, count, name) => {
      const list = [value].flat();
      if (list.length !== count || !list.every(Number.isFinite)) throw new Error(`The data of the dam has no ${name}`);
      return value;
    };
    const { frames, flow, small, loop, pool, drop, range, fall, views } = data;
    const values = {
      frames: numbers(frames, 2, "frames"), sheet: numbers(flow, 2, "flow"), small: numbers(small, 2, "small"), beat: numbers(loop, 1, "loop"),
      land: numbers(pool, 1, "pool"), drop: numbers(drop, 1, "drop"), range: numbers(range, 3, "range"), fall: numbers(fall, 4, "fall"),
    };
    const pictures = Object.fromEntries(["wide", "tall"].map((name) => {
      const { size, gate, water, pipe, marks } = views[name];
      ["gate", "red", "green", "pool", "pipe"].forEach((mark) => numbers(marks[mark], 2, `${name} ${mark}`));
      return [name, {
        size: numbers(size, 2, `${name} size`),
        marks,
        focus: name === "wide" ? [0.64, 1] : [0.5, 1],
        images: {
          plate: `${name}-{light}{size}.webp`, map: `${name}-map.webp`, gate: "gate-{light}.webp", shape: "gate-mask.webp",
          full: "full-{light}.webp", flow: "flow-{light}.webp", sheet: "chute-{light}.webp", pipe: "pipe-{light}.webp", way: "way.webp", zone: "zone.webp", first: "first.webp",
        },
        data: {
          gatebox: numbers(gate, 4, `${name} gate`), waterbox: numbers(water, 4, `${name} water`), pipebox: numbers(pipe, 4, `${name} pipe`),
          red: marks.red, green: marks.green, pool: marks.pool, mouth: marks.pipe,
        },
      }];
    }));
    return { values, pictures };
  }

  function mount(host) {
    const { data, scene, still } = window.Site;
    const guard = typeof AgentCostGuard === "undefined" ? null : AgentCostGuard;
    const section = host.parentElement;
    const get = (name) => section.querySelector(`[data-gate-${name}]`);
    const [form, input, reply, line, yes, no, grip] = ["form", "input", "reply", "line", "yes", "no", "grip"].map(get);
    const jobs = [...form.querySelectorAll("[data-command]")];
    if (!guard) return false;

    const gate = { open: 0, goal: 0, speed: 0 };
    const memory = { past: new Array(MEMORY).fill(0), since: 0 };
    const lamps = { red: 0, green: 0, goal: [1, 0] };
    let state = "";
    let since = 0; // seconds in this state
    let idle = 0;
    let wet = 0;
    let spray = 0;
    let shutting = 0;

    const values = { open: 0, past: memory.past, since: 0, wet: 0, clock: 0, passed: 99, spray: 0, lamps: [0, 0] };
    const live = picture();

    // The buttons and the answers work without the moving picture too.
    function picture() {
      try {
        const { values: fixed, pictures } = layout(data.gate);
        return scene(host, { views: pictures, shader, values: Object.assign(values, fixed), tick, ready: () => (still() ? settle() : live.start()) });
      } catch (error) {
        console.error("The dam stays a still picture", error);
        return null;
      }
    }

    function write(name, text) {
      get(name).textContent = text;
    }

    function enter(next, title, reason) {
      state = next;
      since = 0;
      idle = 0;
      section.dataset.state = next;
      lamps.goal = [Number(next === "waits" || next === "refused"), Number(next === "lifted" || next === "passes")];
      gate.goal = Number(next === "lifted");
      write("title", title);
      write("reason", reason);
      if (still() || !live) settle();
      else live.start();
      keepFocus();
    }

    // A button or a field that goes away gives the focus to the answer, so the
    // keyboard stays at this place of the page.
    function keepFocus() {
      const active = document.activeElement;
      if (section.contains(active) && getComputedStyle(active).visibility === "hidden") get("answer")?.focus({ preventScroll: true });
    }

    function ask(command) {
      const { decision, reason } = judge(guard, command);
      write("wish", wish(command));
      line.textContent = command;
      line.scrollTop = 0;
      goesOn();
      jobs.forEach((job) => job.setAttribute("aria-pressed", String(job.dataset.command === command)));
      const next = { allow: "passes", "approval-required": "waits", block: "refused" }[decision];
      enter(next, WORDS[decision], quote(reason));
    }

    // A very long command fades at its end until somebody has scrolled there.
    function goesOn() {
      line.toggleAttribute("data-more", line.scrollTop + line.clientHeight < line.scrollHeight - 4);
      line.tabIndex = line.scrollHeight > line.clientHeight + 4 ? 0 : -1;
    }

    function answer(accepted) {
      if (state !== "waits") return;
      if (accepted) enter("lifted", "You let it through.", "The gate opened because you said yes.");
      else enter("back", "You sent it back.", "The command does not run.");
    }

    function shut() {
      enter("shut", "The gate shuts again.", "The next command on the list waits too.");
    }

    // Everything at its end at once, for visitors who do not want movement.
    function rest() {
      clearTimeout(shutting);
      if (state === "lifted") shutting = setTimeout(shut, FLOWING * 1000);
      Object.assign(gate, { open: gate.goal, speed: 0 });
      memory.past.fill(gate.open);
      [lamps.red, lamps.green] = lamps.goal;
      wet = spray = gate.open;
      show();
      values.passed = state === "passes" ? 1.6 : 99;
    }

    function settle() {
      rest();
      live?.repaint();
    }

    function show() {
      Object.assign(values, { open: gate.open, since: memory.since, wet, spray, lamps: [lamps.red, lamps.green], passed: state === "passes" ? since : 99 });
    }

    function tick(seconds) {
      if (still()) {
        rest();
        return false;
      }
      clearTimeout(shutting);
      since += seconds;
      idle += seconds;
      values.clock += seconds;
      const moving = hoist(gate, seconds);
      if (state === "lifted" && !moving && since > UP + FLOWING) shut();
      remember(memory, gate.open, seconds);
      const flowing = memory.past.some((open) => open > 0);
      wet = opened(memory, values.land / 3) > 0.02 ? 1 : wet * Math.exp(-seconds / DRYING);
      if (wet < 0.02) wet = 0;
      spray += (opened(memory, values.land + 0.3) - spray) * (1 - Math.exp(-seconds * 1.1));
      if (spray < 0.002) spray = 0;
      const ease = 1 - Math.exp(-seconds * 9);
      lamps.red += (lamps.goal[0] * blink(state, since) - lamps.red) * ease;
      lamps.green += (lamps.goal[1] - lamps.green) * ease;
      show();
      return moving || flowing || spray > 0 || wet > 0 || idle < AWAKE;
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const command = input.value.trim();
      if (!command) return input.focus();
      // The keyboard of a phone would cover the gate. Elsewhere the next letter
      // replaces the command, and Enter sends it again.
      if (window.matchMedia("(pointer: coarse)").matches) input.blur();
      else input.select();
      shrink();
      ask(command);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      form.requestSubmit();
    });
    // The field shows a long command in full while somebody writes in it, and only
    // its beginning in one line at all other times.
    const grow = () => {
      delete input.dataset.short;
      input.style.height = "";
      input.style.height = `${input.scrollHeight + 2}px`;
    };
    const shrink = () => {
      input.dataset.short = "";
      input.style.height = "";
      input.scrollTo(0, 0);
    };
    input.addEventListener("input", grow);
    input.addEventListener("focus", grow);
    input.addEventListener("blur", shrink);
    line.addEventListener("scroll", goesOn, { passive: true });
    jobs.forEach((job) => job.addEventListener("click", () => ask(job.dataset.command)));
    yes.addEventListener("click", () => answer(true));
    no.addEventListener("click", () => answer(false));
    grip?.addEventListener("click", () => answer(true));

    // The longest answers hold their place, so the picture never changes its size.
    const known = jobs.map((job) => job.dataset.command);
    Object.assign(get("wish").parentElement.dataset, { wish: longest(known.map(wish)), line: longest(known) });
    get("reason").parentElement.dataset.reason = longest(known.map((command) => quote(judge(guard, command).reason)));

    get("table").hidden = true;
    form.hidden = reply.hidden = false;
    ask("aws ec2 run-instances");
    return Boolean(live);
  }

  if (typeof window !== "undefined" && window.Site) window.Site.figure("gate", mount);
  if (typeof module !== "undefined") module.exports = { DOWN, FLOWING, MEMORY, STEP, UP, WISHES, WORDS, blink, hoist, judge, layout, opened, remember, shader, wish };
})();

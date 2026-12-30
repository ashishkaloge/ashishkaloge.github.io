// Three ship locks, cut open from the side. The rendered picture is dry. The
// shader pours the water in, turns the gates and carries the ship. The water of
// each chamber runs into the one below, so both levels meet and the gate between
// them can open. Nothing is pumped. Lengths are metres, and heights count from
// the lower canal.
(function () {
  "use strict";

  const GATES = [-96, -32, 32, 96];
  const FLOORS = [-6, -6, 10, 26, 42]; // lower canal, three chambers, upper canal
  const UPPER = 48;
  const HULL = 47;
  const DRAUGHT = 3.6;
  const TOP = 1500 / 9 - 25; // the height of the upper edge of the picture

  // The places where the ship can rest, one after another. `water` holds the
  // level of the three chambers, and `open` says which gates stand open. `see` is
  // the part of the locks that every screen has to show, from left to right, and
  // `base` is the level that a narrow screen keeps at the same height.
  const RESTS = [
    { x: -122, water: [0, 32, 48], open: [1, 0, 0, 0], see: [-147, -96], base: 0, next: "Let the ship in" },
    { x: -61.5, water: [0, 32, 48], open: [0, 0, 0, 0], see: [-98, -30], base: 0, next: "Let the water in" },
    { x: 2.5, water: [16, 16, 48], open: [0, 0, 0, 0], see: [-34, 34], base: 16, next: "Let the water in" },
    { x: 66.5, water: [16, 32, 32], open: [0, 0, 0, 0], see: [30, 98], base: 32, next: "Let the water in" },
    { x: 66.5, water: [16, 32, 48], open: [0, 0, 0, 0], see: [41, 134], base: 32, next: "I confirm" },
    { x: 127.5, water: [16, 32, 48], open: [0, 0, 0, 0], see: [102, 153], base: 43, next: "Start again" },
  ];
  const WAIT_FOR_WORD = 4; // the ship stands before the last gate
  const OUT = 5;

  // What happens on the way from each place to the next, in seconds. `by` names
  // the valves that let the water through, and `back` the ones for the way down.
  const LEGS = [
    { long: 4, sail: [0, 3.1], shut: [0, 2.5, 4] },
    { long: 5.7, fill: [0, 2.4], by: [1], back: [0, 2, 3], open: [1, 2.3, 3.3], sail: [2.8, 5.1], shut: [1, 4.6, 5.7] },
    { long: 5.7, fill: [0, 2.4], by: [2], back: [0, 1, 3], open: [2, 2.3, 3.3], sail: [2.8, 5.1], shut: [2, 4.6, 5.7] },
    { long: 2.6, fill: [0, 2.6], by: [3], back: [0, 1, 2] },
    { long: 4.4, open: [3, 0, 1.1], sail: [0.7, 3.5], shut: [3, 3.2, 4.4] },
    // The ship sails away, the first chamber runs empty, and the ship comes back
    // to the foot of the hill. The view goes down the stairs in the meantime.
    { long: 5.6, fill: [0.2, 2.6], by: [0], back: [1, 2, 3], open: [0, 2.5, 3.5], round: [0, 2.2, 3, 5.6], view: [1.2, 4.4] },
  ];
  const TIMES = LEGS.reduce((list, { long }) => [...list, list.at(-1) + long], [0]);
  const END = TIMES.at(-1);

  const STEPS = [
    "You write the idea, or place blocks on a canvas.",
    "The AI writes a draft, and nothing is applied before you have read it.",
    "You see how the rules behave on past prices. The past does not tell the future.",
    "On paper no real order is placed.",
    "In Approval mode every entry waits for you.",
  ];

  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const share = (t, [from, to]) => Math.max(0, Math.min(1, (t - from) / (to - from)));
  const smooth = (t) => t * t * (3 - 2 * t);
  const heavy = (t) => t * t * t * (t * (t * 6 - 15) + 10);

  // Water that runs from one level to another. The valve opens slowly, then the
  // flow gets weaker as the two levels come closer.
  const VALVE = 0.3;
  const TOTAL = 1 - VALVE / 2;
  const passed = (t) => (t < VALVE ? (t * t) / (2 * VALVE) : t - VALVE / 2);
  const pour = (t) => 1 - (1 - passed(t) / TOTAL) ** 2;
  const flow = (t) => Math.min(1, t / VALVE) * (1 - passed(t) / TOTAL);

  const levels = (water) => [0, ...water, UPPER];
  const part = (x) => GATES.filter((gate) => gate < x).length;

  // The leg at a moment between 0 and END, the time since it began, and its two
  // ends. The last leg leads back to the first place.
  function moment(time) {
    const at = Math.max(0, Math.min(END, time));
    const i = Math.min(LEGS.length - 1, TIMES.findLastIndex((from) => from <= at));
    return { leg: LEGS[i], t: at - TIMES[i], from: RESTS[i], to: RESTS[i + 1] ?? RESTS[0] };
  }

  // Everything the picture needs to know at a moment. `way` is -1 when the ship
  // goes back down.
  function pose(time, way = 1) {
    const { leg, t, from, to } = moment(time);
    const filled = leg.fill ? share(t, leg.fill) : 0;
    const water = from.water.map((level, k) => mix(level, to.water[k], pour(filled)));
    const valves = GATES.map((_, k) => ((way > 0 ? leg.by : leg.back)?.includes(k) ? flow(filled) : 0));
    const open = [...from.open];
    if (leg.open) open[leg.open[0]] += heavy(share(t, leg.open.slice(1)));
    if (leg.shut) open[leg.shut[0]] -= heavy(share(t, leg.shut.slice(1)));
    let x = leg.sail ? mix(from.x, to.x, smooth(share(t, leg.sail))) : from.x;
    if (leg.round) {
      const [leave, gone, back, there] = leg.round;
      const out = share(t, [leave, gone]);
      x = t < back ? from.x + 74 * out * out : mix(-205, to.x, 1 - (1 - share(t, [back, there])) ** 2.4);
    }
    return { x, water, open, valves, float: levels(water)[part(x)] };
  }

  // A screen that shows only a part of the locks stays where it is while a chamber
  // fills, so that the ship is seen to rise, and goes on with the ship.
  function view(time) {
    const { leg, t, from, to } = moment(time);
    const way = leg.sail ? smooth(share(t, leg.sail)) : heavy(share(t, leg.view ?? leg.fill));
    return { from, to, way };
  }

  // The step that belongs to a moment. The last one begins when the ship has come
  // up to the last gate, and it ends when the ship is out of sight.
  function stepAt(time) {
    if (time >= TIMES[OUT] + LEGS[OUT].round[1]) return 0;
    return time >= TIMES[WAIT_FOR_WORD] - 0.5 ? 4 : Math.min(3, part(pose(time).x));
  }

  // The voyage without any picture. It knows where the ship is, where it is
  // going, and what the button does next.
  function voyage() {
    let at = 0;
    let goal = 0; // the number of a place in RESTS, or OUT + 1 for a new round
    let pace = 1;
    let speed = 0;
    let after = null; // where to go when the ship is back at the foot of the hill
    const time = (place) => (place > OUT ? END : TIMES[place]);

    function sail(place, round = false) {
      if (at > TIMES[OUT] && !round) {
        after = place;
        return;
      }
      goal = place;
      pace = Math.max(1, Math.abs(time(goal) - at) / 7);
    }

    return {
      get time() { return at; },
      get speed() { return speed; },
      get pose() { return pose(at, speed < 0 ? -1 : 1); },
      get view() { return view(at); },
      get step() { return stepAt(at); },
      get moving() { return at !== time(goal); },
      get goal() { return goal; },
      // The button says what happens next. It takes one more press while the ship
      // moves, but never the word at the last gate.
      get next() {
        const waiting = this.moving && goal >= WAIT_FOR_WORD;
        return { label: RESTS[waiting ? goal - 1 : Math.min(goal, OUT)].next, ready: !waiting };
      },
      press() {
        if (!this.next.ready) return false;
        sail(goal + 1, goal === OUT);
        return true;
      },
      go(step) { sail(step); },
      tick(seconds) {
        if (!this.moving) return false;
        const left = time(goal) - at;
        speed += (Math.sign(left) * pace - speed) * (1 - Math.exp(-seconds * 7));
        const move = speed * seconds;
        if (Math.sign(move) === Math.sign(left) && Math.abs(move) >= Math.abs(left)) this.land();
        else at += move;
        return true;
      },
      land() {
        at = time(goal);
        speed = 0;
        if (goal <= OUT) return;
        at = 0;
        goal = 0;
        if (after) sail(after);
        after = null;
      },
    };
  }

  const shader = `
    uniform sampler2D plate, gates, ship;
    uniform vec3 u_eye, u_water;
    uniform vec4 u_open, u_flow, u_shut, u_vessel, u_hull, u_words;
    uniform float u_box[16], u_edge[64], u_clock;

    const vec4 GATE = vec4(-96., -32., 32., 96.);
    const vec2 EYE = vec2(-50., 58.3333);

    // Pixels of the picture to metres on the cut, and back.
    vec2 metres(vec2 q) { return vec2(q.x / 9. - 160., 141.6667 - q.y / 9.); }
    vec2 pixels(vec2 m) { return vec2(m.x + 160., 141.6667 - m.y) * 9.; }

    // The parts are the lower canal, the three chambers and the upper canal.
    float levelOf(float n) { return n < .5 ? 0. : n < 1.5 ? u_water.x : n < 2.5 ? u_water.y : n < 3.5 ? u_water.z : 48.; }
    float floorOf(float n) { return n < 1.5 ? -6. : n < 2.5 ? 10. : n < 3.5 ? 26. : 42.; }

    // A gate leaf between two of its rendered steps. Both are stretched to the
    // width in between, so that its edges never show twice.
    vec4 leaf(int i, vec2 q, float grain) {
      vec4 box = vec4(u_box[i * 4], u_box[i * 4 + 1], u_box[i * 4 + 2], u_box[i * 4 + 3]);
      vec2 at = (q - box.xy) / box.zw;
      if (at.x < 0. || at.y < 0. || at.x > 1. || at.y > 1.) return vec4(0);
      float t = clamp(u_open[i], 0., 1.) * 7., a = min(floor(t), 6.), f = t - a;
      int k = i * 16 + int(a) * 2;
      vec2 e = vec2(u_edge[k], u_edge[k + 1]), g = vec2(u_edge[k + 2], u_edge[k + 3]), now = mix(e, g, f);
      float s = (at.x - now.x) / (now.y - now.x);
      vec2 cell = vec2(1. / 8., 1. / 4.);
      float lod = log2(max(1., grain * float(textureSize(gates, 0).x) / 8. / box.z)) - .3;
      vec2 one = vec2(clamp(mix(e.x, e.y, s), .003, .997), at.y), two = vec2(clamp(mix(g.x, g.y, s), .003, .997), at.y);
      return mix(textureLod(gates, (vec2(a, float(i)) + one) * cell, lod), textureLod(gates, (vec2(a + 1., float(i)) + two) * cell, lod), f);
    }

    vec4 vessel(vec2 m, float lod) {
      vec2 at = (pixels(m) - pixels(u_vessel.xy) - u_hull.xy) / u_hull.zw;
      vec2 in_ = step(vec2(0), at) * step(at, vec2(1));
      return textureLod(ship, at, lod) * in_.x * in_.y;
    }

    // How much sun a point of the far wall gets. The ship and the gates throw
    // their shadows on it. Under water the light falls more steeply and spreads.
    float sunlit(vec2 m, float level) {
      float wet = max(level - m.y, 0.), under = wet / 2.5, dark = 0.;
      for (int i = 0; i < 7; i++) {
        float t = 1.2 + 1.6 * float(i);
        vec2 at = vec2(m.x - 1.667 * t, t < under ? m.y + 2.5 * t : m.y + wet + (t - under) * 1.381);
        dark = max(dark, vessel(at, 3. + min(under, 2.)).a);
      }
      for (int i = 0; i < 4; i++) {
        float turn = 1.2497 * (1. - u_open[i]), t = (m.x - GATE[i] + 1.2) / (1.667 + 1. / max(tan(turn), .001));
        float up = t < under ? 2.5 * t : wet + (t - under) * 1.381, top = i == 0 ? 17.9 : i == 1 ? 33.9 : 49.9;
        float edge = .06 + t * .02 + under * .5, reach = 6.64 * sin(turn);
        float wide = smoothstep(0., .1, t) * smoothstep(reach + edge, reach - edge, t);
        float high = smoothstep(top + edge, top - edge, m.y + up) * step(floorOf(float(i) + 1.), m.y + up);
        dark = max(dark, wide * high);
      }
      return 1. - dark * (1. - .45 * smoothstep(0., 3., wet));
    }

    // Slow light that comes down through the waves.
    float shafts(float x) {
      float a = noise(vec2(x * .16 + u_clock * .05, u_clock * .10));
      float b = noise(vec2(x * .55 - u_clock * .09, 5. + u_clock * .16));
      float c = noise(vec2(x * 1.7 + u_clock * .12, 9. + u_clock * .22));
      return smoothstep(.30, .80, a * .5 + b * .33 + c * .17);
    }
    float web(vec2 p) {
      float a = 1. - abs(2. * noise(p + vec2(u_clock * .35, u_clock * .12)) - 1.), b = 1. - abs(2. * noise(p * 1.31 + vec2(4. - u_clock * .28, u_clock * .21)) - 1.);
      return pow(a * b, 3.) * 2.2;
    }

    // Water that comes up through an opening of the floor, full of small bubbles.
    // It spreads on its way, breaks into swirls and gets thinner. x is the
    // distance from the middle of the opening, and h the height above it.
    float boil(float x, float h, float seed) {
      const mat2 TURN = mat2(.8, .6, -.6, .8);
      float sway = (noise(vec2(h * .30 - u_clock * 1.3, seed)) - .5) * .9 + (noise(vec2(h * .85 - u_clock * 2.6, seed + 4.)) - .5) * .5;
      float wide = .34 + .20 * h, at = (x + sway * smoothstep(0., 4., h)) / wide;
      vec2 p = vec2(x * 1.1 + seed * 3., h * .8 - u_clock * 3.4);
      float swirl = noise(TURN * p) * .5 + noise(TURN * TURN * p * 2.1 + 5.) * .3 + noise(TURN * p * 4.4 + 9.) * .2;
      float core = exp(-at * at) * mix(1., smoothstep(.24, .66, swirl), smoothstep(0., 2.5, h));
      return core * (.18 + .82 * exp(-h / 6.5));
    }

    // The words keep an empty sky. Hills dissolve in mist where they would touch.
    float mist(vec2 q, vec2 corner) { return smoothstep(-30., 100., max(q.x - corner.x, q.y - corner.y) + 70. * (cloud(q * .011) - .5)); }

    vec4 scene(vec2 p) {
      vec2 q = u_eye.xy + p * u_eye.z;
      float grain = u_eye.z * fwidth(p.x), px = grain / 9.;
      vec2 m = metres(q), whole = vec2(2880., 1500.);

      float n = 0.;
      for (int i = 0; i < 4; i++) n += step(u_shut[i], m.x);
      float level = levelOf(n), bed = floorOf(dot(step(GATE - 2.6, vec4(m.x)), vec4(1)));
      float stair = dot(step(GATE - 4.6, vec4(m.x)), vec4(1)), wall = stair < .5 ? 3. : stair < 1.5 ? 18.2 : stair < 2.5 ? 34.2 : 50.2;
      bool inside_ = m.y > bed && m.y < wall;

      // The surface is calm. It gets rough over the openings when a chamber fills,
      // and around a ship that moves.
      float stir = n < 3.5 ? u_flow[int(n)] : 0.;
      float side = (GATE[int(min(n, 3.))] - 9.5 - m.x) / 8., near = clamp(floor(side + .5), 0., n < .5 ? 6. : 5.), off = (side - near) * 8.;
      float rough = stir * exp(-off * off / 7.);
      float wake = min(1., abs(u_vessel.z) / 16.), along = (m.x - u_vessel.x) * sign(u_vessel.z + .001);
      float calm = level;
      level += .014 * sin(m.x * 1.1 + u_clock * 1.7) + .011 * sin(m.x * 2.3 - u_clock * 2.3) + rough * .5 * (noise(vec2(m.x * 1.6, u_clock * 4.)) - .35);
      level += wake * (.30 * exp(-abs(along - 24.) / 2.2) + .09 * sin(along * 1.3 + u_clock * 5.) * smoothstep(-60., -24., along) * step(along, -20.));
      float deep = level - m.y;

      vec2 bend = vec2(0);
      if (deep > 0. && inside_) {
        bend = vec2(noise(m * vec2(.5, .3) + u_clock * vec2(.5, .3)), noise(m * vec2(.4, .5) + 9. - u_clock * vec2(.4, .5))) - .5;
        bend *= vec2(3.2, 2.2) * smoothstep(0., 1.5, deep) * smoothstep(0., .8, m.y - bed);
      }
      vec4 land = texture(plate, (q + bend) / whole, -.5);
      float clear = mist(q, u_words.xy) * mist(q, u_words.zw);
      land *= clear;

      if (inside_ && u_night < .5) land.rgb *= mix(vec3(.38, .42, .50), vec3(1), sunlit(m, level));
      vec4 steel = vec4(0);
      for (int i = 0; i < 4; i++) {
        steel = over(leaf(i, q + bend * .5, grain), steel);
        // No gate is quite tight. A little water runs down where the leaves meet.
        float high = levelOf(float(i) + 1.), low = levelOf(float(i)), gap = u_shut[i] - m.x, fall = high - m.y;
        if (gap > -.1 && gap < 1.2 && fall > .4 && m.y > max(low, floorOf(float(i) + 1.))) {
          float thread = .30 * noise(vec2(m.y * .5 + u_clock * 5., float(i) * 9.)) + .02 * fall, thin = .10 + .012 * fall + px * .4;
          float run = (.45 + .55 * noise(vec2(gap * 5., m.y * .5 + u_clock * 6.))) * exp(-pow((gap - .12 - thread) / thin, 2.));
          steel.rgb = mix(steel.rgb, vec3(.80, .89, .88) * mix(1., .4, u_night), run * min(1., (high - low) / 6.) * .5 * steel.a);
        }
      }
      land = over(steel * clear, land);
      vec4 boat = vessel(m, log2(max(1., grain * float(textureSize(ship, 0).x) / u_hull.z)) - .3);

      // The pipes below the floor, always full.
      for (int i = 0; i < 4; i++) {
        float f = floorOf(float(i)), up = floorOf(float(i) + 1.), g = GATE[i], left = i == 0 ? g - 58. : g - 50.;
        bool shaft = m.x > g + 2.6 && m.x < g + 4.3 && m.y > f - 3.4 && m.y < up;
        bool pipe = m.x > left && m.x < g + 4.3 && m.y > f - 3.4 && m.y < f - 1.7;
        float nearest = clamp(floor((g - 9.5 - m.x) / 8. + .5), 0., i == 0 ? 6. : 5.);
        bool port = abs(g - 9.5 - 8. * nearest - m.x) < .5 && m.y > f - 1.8 && m.y < f;
        if (!(shaft || pipe || port)) continue;
        vec2 run = shaft ? vec2(m.y * .30 + u_clock * 3.4, m.x * 2.6) : port ? vec2(m.y * .8 - u_clock * 3.4, m.x * 2.6) : vec2(m.x * .30 + u_clock * 3.4, m.y * 2.6);
        float rush = smoothstep(.45, .85, noise(run) * .6 + noise(run * 2.7) * .4) * u_flow[i];
        vec3 c = land.rgb * land.rgb * vec3(.35, .8, .8) + mix(vec3(.010, .060, .062), vec3(.002, .012, .014), u_night) * (1. + rush * 5.);
        vec2 v = m - vec2(g + 3.45, up - 4.2);
        float turn = 1.5708 * smoothstep(0., .25, u_flow[i]);
        v = vec2(v.x * cos(turn) + v.y * sin(turn), v.y * cos(turn) - v.x * sin(turn));
        float disc = smoothstep(.17 + px, .17, abs(v.y)) * step(abs(v.x), .85);
        c = mix(c, mix(vec3(.62, .22, .07), vec3(.16, .055, .02), u_night), disc);
        land.rgb = sqrt(c);
      }

      vec3 foam_ = mix(vec3(.93, .98, .97), vec3(.42, .50, .52), u_night);
      if (deep > 0. && m.y > bed) {
        // Down through the water. Red goes first, so it gets green and then blue.
        float start = n < .5 ? -400. : u_shut[int(n) - 1], from = m.x - .667 * deep;
        float hull = smoothstep(-26., -20., from - u_vessel.x) * smoothstep(25., 18., from - u_vessel.x) * smoothstep(2.4, 5., deep + u_vessel.y - level);
        float lit = mix(.45, 1., smoothstep(-2., 4., from - start)) * (1. - .75 * hull);
        float beam = shafts(from) * exp(-deep / 13.);
        vec3 light = exp(-vec3(.120, .040, .034) * deep);
        vec3 body = mix(vec3(.058, .262, .250), vec3(.004, .024, .027), u_night) * (.52 + lit * (.36 + .72 * beam));
        if (u_night > .5) body *= .45 + 10. * dot(textureLod(plate, q / whole, 6.5).rgb, vec3(.33));
        body *= 1. + .7 * exp(-deep / .5);
        vec3 gone = vec3(.170, .062, .060);
        float far = 12. - 5. * steel.a;
        vec3 back = land.rgb * land.rgb * (1. + (1. - u_night) * lit * 1.5 * web(vec2(from * .55, m.y * .22)) * exp(-deep / 5.));
        vec3 c = back * light * exp(-gone * far) + body * light * (1. - exp(-gone * far));
        vec3 s = boat.rgb / max(boat.a, .001);
        s = s * s * sqrt(light) * exp(-gone * 1.0) + body * light * (1. - exp(-gone * 1.7));
        c = mix(c, s, boat.a);
        float rise = stir > .01 ? stir * boil(off, m.y - floorOf(n), near + n * 7.) : 0.;
        float churn = wake * smoothstep(-44., -24., along) * step(along, -21.) * exp(-abs(deep - 2.2) / 1.1) * noise(vec2(along * .9 + u_clock * 6., m.y * 2.2));
        c = mix(c, mix(vec3(.40, .72, .69), vec3(.085, .185, .18), u_night) * (.45 + .55 * light), clamp(rise * .9 + churn * .7, 0., .9) * (1. - boat.a * .8));
        land.rgb = sqrt(c);
      } else {
        // The surface itself, seen from a little above, runs back to the far wall.
        float far = EYE.y + (calm - EYE.y) * (steel.a > .5 ? .9886 : .9766), at = clamp((m.y - level) / max(far - level, .001), 0., 1.);
        if (inside_ && level > bed && m.y < far + 1.) {
          float glint = smoothstep(.36, .82, noise(vec2(m.x * .32 + u_clock * .3, at * 3.4 - u_clock * .5)) * .6 + noise(vec2(m.x * 1.1 - u_clock * .5, at * 7.)) * .4);
          vec3 mirror = texture(plate, pixels(vec2(m.x, far + .3 + (1. - at) * 1.4)) / whole).rgb;
          vec3 sky = mix(vec3(.78, .88, .89), vec3(.24, .25, .23), u_night);
          vec3 top = mix(mirror * vec3(.55, .70, .68), sky, .20 + .42 * glint) * mix(1., .55, steel.a);
          land.rgb *= 1. - .4 * exp(-max(m.y - far, 0.) / .10);
          land.rgb = mix(land.rgb, top, smoothstep(far + px * .5, far - px * .5, m.y));
        }
        land = over(boat, land);
      }

      if (level > bed) {
        // A bright line where the cut goes through the surface, with foam on it.
        float foam = rough * .8 + wake * (.9 * exp(-abs(along - 23.6) / 1.4) + .5 * smoothstep(-70., -23., along) * step(along, -22.) + .2 * step(abs(along), 23.));
        float size = max(.07, px * .55) + foam * (.08 + .22 * noise(vec2(m.x * 3. + u_clock * 2., u_clock * 3.)));
        land.rgb = mix(land.rgb, foam_, smoothstep(size + px, size, abs(deep)) * step(bed, m.y) * (.82 + .18 * min(foam, 1.)));
      }

      // By night the lamps around the ship are the brightest.
      if (u_night > .5) land.rgb *= 1. - .40 * smoothstep(24., 66., abs(m.x - u_vessel.x)) * smoothstep(wall + 16., wall + 5., m.y) * step(bed, m.y);
      return land;
    }`;

  function mount(host) {
    const { data, scene, still } = window.Site;
    const section = host.closest("section");
    openWindow(section);
    const button = section.querySelector("[data-locks-next]");
    const answer = section.querySelector("[data-locks-answer]");
    const words = [...section.querySelectorAll(".stage__text > *")];
    const steps = [...host.querySelectorAll("[data-locks-step]")];
    const items = steps.map((step) => step.parentElement);
    const places = items.map(({ style }) => ["--x", "--y"].map((name) => Number(style.getPropertyValue(name))));
    const { boxes, edges } = data.locks;
    const trip = voyage();
    let said = -1;
    let clock = 0;
    let rest = 0;
    let ends = []; // the lower right corners of the headline and of the lead
    let sizes = []; // width and height of the five steps
    let sky = [0, 0, 0, 0]; // the same corners in picture pixels
    let live = null;

    // The first metre on the left of a screen that shows so many metres, for a
    // ship that rests at a place. It stands in the middle if nothing important
    // gets lost, and under the words on a narrow screen it goes with the ship.
    function side({ x, see }, across) {
      const wish = live.name === "tall" ? x - across * 0.44 : -across / 2;
      return clamp(clamp(wish, see[1] - across, see[0]), -160, 160 - across);
    }

    // How many metres a narrow screen shows. The ship keeps its room to rise
    // between the lower edge and the words.
    function reach() {
      const { clientWidth: width, clientHeight: height } = host;
      const room = height - Math.max(0, ...ends.map(([, bottom]) => bottom));
      return clamp((width * 55) / Math.max(room, 90), 93 + Math.max(0, width - 390) * 0.09, 170);
    }

    // The part of the picture that shows. x and y are its corner in picture
    // pixels, and z is the size of a point. A wide screen shows the whole locks,
    // or at least all of their height.
    function eye({ from, to, way } = trip.view) {
      const { name, frame } = live;
      const across = name === "tall" ? reach() : frame.width / 9;
      const left = (mix(side(from, across), side(to, across), way) + 160) * 9;
      if (name !== "tall") return [left - frame.x, 0, 1];
      const size = (across * 9) / frame.width;
      const foot = (TOP - mix(from.base, to.base, way) + 21.5) * 9;
      return [left - frame.x * size, foot - (frame.y + frame.height) * size, size];
    }

    live = scene(host, {
      views: {
        wide: { size: [2880, 1500], focus: [0.5, 1], images: { plate: "wide-{light}{size}.webp", gates: "gates-{light}.webp", ship: "ship-{light}.webp" } },
        tall: {
          size: [2000, 2000],
          images: {
            // A tablet that stands upright shows more pixels than a phone.
            get plate() { return host.clientWidth * Math.min(devicePixelRatio, 2) > 1000 ? "wide-{light}.webp" : "tall-{light}.webp"; },
            gates: "gates-{light}.webp",
            ship: "ship-{light}.webp",
          },
        },
      },
      shader,
      values: {
        get eye() { return eye(); },
        get water() { return trip.pose.water; },
        get open() { return trip.pose.open; },
        get flow() { return trip.pose.valves; },
        get vessel() { return vessel(); },
        get clock() { return clock; },
        hull: data.locks.ship,
        get words() { return sky; },
        box: boxes.flat(),
        edge: edges.flat(2),
        shut: boxes.map(([x, , width], i) => (x + edges[i][0][1] * width) / 9 - 160),
      },
      tick(seconds) {
        if (still()) {
          trip.land();
          show();
          return false;
        }
        rest = trip.tick(seconds) ? 0 : rest + seconds;
        const calm = Math.max(0, Math.min(1, (14 - rest) / 5));
        clock += seconds * calm;
        show();
        return calm > 0;
      },
      ready: begin,
    });
    if (!live) return false;

    // Where the ship is, how high it floats, and how fast it goes.
    function vessel() {
      const { x, float, valves } = trip.pose;
      const before = pose(trip.time - 0.02).x;
      const speed = trip.moving && Math.abs(x - before) < 20 ? ((x - before) / 0.02) * trip.speed : 0;
      const stir = Math.max(...valves);
      return [x + stir * 0.25 * Math.sin(clock * 2.1), float + stir * 0.08 * Math.sin(clock * 5.3), speed, 0];
    }

    function show() {
      const { label, ready } = trip.next;
      if (button.textContent !== label) button.textContent = label;
      button.setAttribute("aria-disabled", String(!ready));
      if (trip.step !== said) {
        said = trip.step;
        answer.textContent = STEPS[said];
      }
      steps.forEach((step, i) => step.setAttribute("aria-current", i === said ? "step" : "false"));
      place();
    }

    function measure() {
      const box = host.getBoundingClientRect();
      ends = words.slice(0, 2).map((word) => {
        const at = word.getBoundingClientRect();
        return [at.right - box.left, at.bottom - box.top];
      });
      if (!live.frame) return;
      items.forEach((item) => item.classList.remove("is-split"));
      const whole = items.map(size);
      // A step takes two lines if it would not fit where the ship rests for it.
      RESTS.forEach((from, n) => {
        const i = Math.min(n, 4);
        if (start(i, corner({ from, to: from, way: 0 })) + whole[i][0] > host.clientWidth - MARGIN) items[i].classList.add("is-split");
      });
      sizes = items.map(size);
      place();
    }

    // The words of a step without the space around them.
    function size(item) {
      const range = document.createRange();
      range.selectNodeContents(item.firstElementChild);
      const { width, height } = range.getBoundingClientRect();
      return [width, height];
    }

    // The upper left corner of the screen in picture pixels, and the size of a
    // point of the page.
    function corner(view) {
      const { frame } = live;
      const [x, y, size] = eye(view);
      return [x + frame.x * size, y + frame.y * size, size / frame.scale];
    }

    // Where a step begins on the screen. The steps are painted on the rock, so they
    // move with the picture.
    const MARGIN = 16;
    const start = (i, [left, , point]) => Math.max(MARGIN, (places[i][0] - left) / point);

    function place() {
      if (!live.frame) return;
      const at = corner();
      const [left, top, point] = at;
      const roof = Math.max(...ends.map(([, bottom]) => bottom));
      // On a phone the words fill the screen, so the mist does too.
      const far = ([right]) => (right > host.clientWidth * 0.85 ? 1e4 : left + right * point);
      sky = ends.flatMap((end) => [far(end), top + end[1] * point]);
      // Where two steps are too close to each other, the present one stays.
      const from = [...items.map((_, i) => start(i, at)), host.clientWidth];
      const touches = (i) => from[i] + sizes[i][0] + MARGIN > from[i + 1];
      items.forEach((item, i) => {
        const [width, height] = sizes[i];
        const down = (places[i][1] - top) / point;
        const crowded = i !== said && (touches(i) || (i === said + 1 && said >= 0 && touches(said)));
        const outside = from[i] + width > host.clientWidth - MARGIN || down < roof || down + height > host.clientHeight - MARGIN / 2;
        item.style.setProperty("--at", `${from[i]}px ${down}px`);
        item.toggleAttribute("data-away", crowded || outside);
      });
    }

    // The ship comes in when half of the picture is on the screen.
    function begin() {
      measure();
      show();
      new IntersectionObserver((entries, watch) => {
        if (!entries.at(-1).isIntersecting) return;
        watch.disconnect();
        if (trip.goal === 0) act(() => trip.go(1));
      }, { threshold: 0.5 }).observe(host);
    }

    function act(change) {
      change();
      rest = 0;
      if (still()) trip.land();
      show();
      live.repaint();
      live.start();
    }

    button.hidden = false;
    button.addEventListener("click", () => act(() => trip.press()));
    steps.forEach((step, i) => {
      step.disabled = false;
      step.addEventListener("click", () => act(() => trip.go(i)));
    });
    new ResizeObserver(measure).observe(host);
    document.fonts?.ready.then(measure);
    return true;
  }

  // The window with the strategy builder is a plain dialog that also works without
  // this script. There the browser closes it when somebody presses beside it, but
  // on a touch screen the same press then reaches the link or button below. So the
  // script closes it with the click, which stays in the window.
  function openWindow(section) {
    const button = section.querySelector("[data-locks-open]");
    const sheet = section.querySelector("[data-locks-window]");
    let beside = false;
    if (!("commandForElement" in HTMLButtonElement.prototype)) button.addEventListener("click", () => sheet.showModal());
    sheet.setAttribute("closedby", "closerequest");
    sheet.addEventListener("pointerdown", (event) => { beside = event.target === sheet; });
    sheet.addEventListener("click", (event) => {
      if (beside && event.target === sheet) sheet.close();
    });
  }

  if (typeof window !== "undefined") window.Site.figure("locks", mount);
  if (typeof module !== "undefined") {
    module.exports = { DRAUGHT, END, FLOORS, GATES, HULL, LEGS, OUT, RESTS, STEPS, TIMES, UPPER, flow, levels, part, pose, pour, stepAt, view, voyage };
  }
})();

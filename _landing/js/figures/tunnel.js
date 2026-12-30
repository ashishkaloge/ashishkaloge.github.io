// Two tunnel boring machines dig towards each other. Each lamp in the rock is a
// problem that one reviewer found, and it only turns bright when the other side
// has checked it. The machines are pictures that slide along the tunnel, and the
// finished tunnel shows behind them.
(function () {
  "use strict";

  // From left to right in the picture. Claude Code reaches the first two and
  // Codex the other three. `number` is the number of the finding in the report.
  const FINDINGS = [
    { number: 1, by: 0, plain: "On the night the clocks go forward, a time could come out one hour wrong.", proof: "It was real in versions 1.11.22 and 1.11.23." },
    { number: 4, by: 0, plain: "Some dates before 1970 came out slightly wrong.", proof: "It is the same bug as number 3 in different words." },
    { number: 3, by: 1, plain: "Some dates before 1970 came out slightly wrong.", proof: "It was real in versions 1.11.22 and 1.11.23." },
    { number: 2, by: 1, plain: "An empty date stopped the code with an error.", proof: "It was real in version 1.11.22 and fixed in 1.11.23." },
    { number: 5, by: 1, plain: "One new test passes in summer and fails in winter.", proof: "I did not check this one." },
  ];
  const NAMES = ["Claude Code", "Codex"];
  const COUNTS = ["no problem", "one problem", "two problems", "three problems"];

  const DIG = 5.4; // seconds for the whole way
  const APART = 1.6; // metres from the middle to each cutting face at the end
  const PUFF = 0.62; // seconds from the first falling stone to the dust
  const PASS = 1.1; // and to the finished tunnel, which comes out of the dust from the middle to both sides
  const SOFT = 3.2; // metres on each side of that border in which one changes into the other
  const FIRST = 2.9; // seconds from the fall of the wall to the first bright lamp
  const EACH = 0.36; // seconds between two lamps
  const LEAVE = FIRST + EACH * FINDINGS.length + 0.3; // then the signal shows green
  const CLOSE = 0.9; // seconds until the rock is whole again
  const COACHES = 7;
  const FAST = 46; // metres in a second
  const TRY = 0.045; // the part of the way that the machines dig by themselves
  // The night is this much darker than its picture files. They hold value ** (1 / 1.6),
  // and WebP takes a little light out of them, which the smaller number gives back.
  const LIFT = 1.45;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const smooth = (from, to, value) => {
    const t = clamp((value - from) / (to - from), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // Where both cutting faces stand when this part of the way is dug.
  function faces({ start, mid }, dug) {
    return start.map((from) => from + (mid + Math.sign(from - mid) * APART - from) * dug);
  }

  // How far the machines have to come, from 0 to 1, until one reaches each crack.
  function stops(view) {
    const end = faces(view, 1);
    return view.cracks.map((x, i) => (x - view.start[FINDINGS[i].by]) / (end[FINDINGS[i].by] - view.start[FINDINGS[i].by]));
  }

  // Which problems are found when both machines have come this far.
  function found(view, dug) {
    return stops(view).map((stop) => dug >= stop);
  }

  // How many metres of the finished tunnel stand to each side of the middle,
  // this many seconds after the wall began to fall. It follows the dust.
  function passed(after) {
    const t = after - PASS;
    if (t <= 0) return -SOFT;
    return after > 5 ? 999 : (1.6 + 27 * (1 - Math.exp(-1.1 * t)) + SOFT) * smooth(0, 0.2, t) - SOFT;
  }

  // The place in a sheet of pictures that were taken at these times.
  function moment(times, at) {
    const next = times.findIndex((time) => time > at);
    if (next < 0) return times.length - 1;
    return next ? next - 1 + (at - times[next - 1]) / (times[next] - times[next - 1]) : 0;
  }

  // How many lamps are bright, this many seconds after the wall has fallen.
  function checked(after) {
    return clamp(Math.floor((after - FIRST) / EACH) + 1, 0, FINDINGS.length);
  }

  // The words beside the controls. `after` is below zero until the wall falls.
  function answer({ dug, after, lamps, picked }) {
    const bright = after < 0 ? 0 : checked(after);
    if (picked >= 0) {
      const { by, plain, proof } = FINDINGS[picked];
      return picked < bright
        ? { title: plain, text: `${NAMES[by]} found this. ${NAMES[1 - by]} checked it and agreed. ${proof}` }
        : { title: plain, text: `${NAMES[by]} found this. ${NAMES[1 - by]} has not checked it yet, so it does not count.` };
    }
    if (bright === FINDINGS.length) return { title: "Both sides agree on five problems.", text: "The run took 5 minutes and 42 seconds. Two of the five are the same bug in different words. Press a lamp or a number to read the problem." };
    if (after >= 0) return { title: "The two ends have met.", text: "Now each one checks what the other found." };
    const count = NAMES.map((_, by) => lamps.filter((on, i) => on && FINDINGS[i].by === by).length);
    if (count[0] + count[1]) return { title: `Claude Code found ${COUNTS[count[0]]} and Codex found ${COUNTS[count[1]]}.`, text: "A dim lamp is a problem that only one of them has seen, so it does not count yet." };
    return { title: "Both read the same change.", text: dug > TRY * 1.5 ? "Neither of them sees the work of the other." : "Neither of them sees the work of the other. Start them, or pull one of the machines." };
  }

  function label({ running, dug, after }) {
    if (after >= 0) return "Dig again";
    if (running) return "Stop both machines";
    return dug > TRY * 1.5 ? "Go on digging" : "Start both machines";
  }

  const shader = `
    uniform sampler2D plate, tunnel, glow, left, right, leftLight, rightLight, leftHead, rightHead, train, fall, dust;
    uniform vec4 u_band, u_glow, u_leftAt, u_rightAt, u_leftHeadAt, u_rightHeadAt, u_leftLightAt, u_rightLightAt, u_signal, u_fallAt, u_dustAt;
    uniform vec3 u_lens, u_eye;
    uniform vec2 u_seam, u_faces, u_digging, u_row, u_fallGrid, u_dustGrid, u_falling, u_dusty;
    uniform float u_mid, u_mouth, u_done, u_shown, u_here, u_passed, u_turn, u_frames, u_after, u_nose, u_long, u_cars, u_stops, u_go;
    uniform float u_lamp[5], u_cracks[5], u_spots[10];
    const float CUT = -1.8, SLOPE = .012;

    // The middle of the tunnel rises a little towards the middle of the mountain.
    float axis(float x) { return -SLOPE * (sqrt((x - u_mid) * (x - u_mid) + 64.) - 8.); }
    // Metres along the tunnel and up, on an upright plane y metres behind the track.
    vec2 metres(vec2 p, float y) { return u_eye.xz + vec2(p.x - u_lens.y, u_lens.z - p.y) * (y - u_eye.y) / u_lens.x; }

    // More or less light in powers of two. Bright places stay below white.
    vec3 relit(vec3 color, vec3 stops) {
      vec3 base = pow(max(color, 0.), vec3(2.2)), lit = base * exp2(stops);
      vec3 more = base + (1. - base) * (1. - exp(-max(lit - base, 0.) / max(1. - base, .02)));
      return pow(mix(more, lit, step(lit, base)), vec3(1. / 2.2));
    }
    vec3 change(sampler2D light, vec2 p, vec4 box) {
      vec2 at = (p - box.xy) / box.zw, in_ = step(vec2(0), at) * step(at, vec2(1));
      vec3 stops = (texture(light, at).rgb - 128. / 255.) * u_stops;
      return stops * smoothstep(vec3(.03), vec3(.12), abs(stops)) * 1.1 * in_.x * in_.y;
    }

    // The night pictures keep their dark parts brighter in the file, where they
    // would lose too much otherwise.
    vec4 dark(vec4 c) {
      if (u_night < .5 || c.a < .004) return c;
      return vec4(pow(c.rgb / c.a, vec3(LIFT)) * c.a, c.a);
    }

    vec4 coach(vec2 p) {
      vec2 m = metres(p, -1.62), unit = vec2(1. / (u_long * u_cars), -1. / u_row.y) * .7, dx = dFdx(m) * unit, dy = dFdy(m) * unit;
      float back = (u_nose - m.x) / u_long, n = floor(back), up = (m.y - axis(m.x) - u_row.x) / u_row.y;
      if (back < 0. || n >= ${COACHES}. || up < 0. || up > 1.) return vec4(0);
      float pick = n == 0. ? 3. : n == ${COACHES - 1}. ? 0. : mod(n, 3.) == 1. ? 1. : 2.;
      vec4 c = textureGrad(train, vec2((pick + clamp(1. - fract(back), .003, .997)) / u_cars, 1. - up), dx, dy);
      // The picture shows it in the lit tunnel. Outside by night only its windows and
      // the paint under the two lamps of the station are bright.
      float outside = u_night * smoothstep(u_mouth + 2., u_mouth - 8., m.x);
      float window = smoothstep(.45, .47, up) * smoothstep(.66, .64, up) * smoothstep(.05, .10, 1. - c.b / max(c.r, .01));
      float lamps = exp(-pow((m.x - u_mouth + 5.2) / 4., 2.)) + exp(-pow((m.x - u_mouth + 17.) / 4., 2.));
      c.rgb *= mix(1., mix(.5 + .3 * lamps, 1., window), outside);
      return c;
    }

    // One picture of the dust. The curve between two points of the picture is
    // round, so its few points cannot be seen.
    vec4 puff(vec2 at, float n) {
      vec2 size = vec2(textureSize(dust, 0)) / u_dustGrid, q = clamp(at * size, vec2(.6), size - .6) - .5, i = floor(q), f = q - i;
      q = (i + f * f * (3. - 2. * f) + .5) / size;
      return textureLod(dust, (vec2(mod(n, u_dustGrid.x), floor(n / u_dustGrid.x)) + q) / u_dustGrid, 0.);
    }
    vec4 cloudy(vec2 m) {
      vec2 at = vec2(m.x - u_mid - u_dustAt.x, u_dustAt.y - m.y + axis(m.x)) / u_dustAt.zw;
      if (u_dusty.y <= 0. || at.x < 0. || at.x > 1. || at.y < 0. || at.y > 1.) return vec4(0);
      vec4 now = mix(puff(at, floor(u_dusty.x)), puff(at, floor(u_dusty.x) + 1.), fract(u_dusty.x));
      vec2 edge = smoothstep(vec2(0), vec2(.05), at) * smoothstep(vec2(0), vec2(.05), 1. - at);
      return dark(now) * u_dusty.y * edge.x * edge.y;
    }

    // Small stones that break out of the rock in front of a cutting head, and a
    // little dust around them.
    vec4 chips(vec2 m, float face, float way, float power) {
      vec2 q = vec2((m.x - face) * way, m.y - axis(face));
      if (power < .01 || q.x < -2.6 || q.x > 4. || abs(q.y) > 6.5) return vec4(0);
      float near = exp(-pow((q.x + q.y * q.y * .07 - .7) / 1.5, 2.)) * smoothstep(-6.4, -3.6, q.y) * smoothstep(5.6, 1.5, q.y);
      float a = near * smoothstep(.28, .80, cloud(vec2(q.x * .55 + way * 7., q.y * .42 + u_time * .5))) * .42 * power;
      vec4 color = vec4(mix(vec3(.60, .54, .46), vec3(.40, .33, .25), u_night) * a, a);
      for (int k = 0; k < 22; k++) {
        float id = float(k) + way * 40., life = .62 + .42 * hash(vec2(id, 1.)), beat = u_time / life + hash(vec2(id, 2.)), n = floor(beat), t = fract(beat) * life;
        vec4 h = vec4(hash(vec2(id, n)), hash(vec2(n, id + 3.)), hash(vec2(id + 9., n)), hash(vec2(n + 5., id)));
        float z = 4.1 - 6.6 * h.x, half_ = mix(.07, .27, h.y * h.y);
        vec2 c = q - vec2(.15 - z * z * .085 + .8 * h.z + (.2 + .7 * h.w) * t, z - .4 * t - 4.9 * t * t);
        float turned = h.z * 6. + t * (h.w - .5) * 16., co = cos(turned), si = sin(turned);
        c = mat2(co, -si, si, co) * c * vec2(1., 1.25);
        float on = smoothstep(half_ + .05, half_ - .02, max(abs(c.x), abs(c.y)) * .75 + (abs(c.x) + abs(c.y)) * .25) * step(h.w, power) * smoothstep(life, life * .8, t) * smoothstep(0., .05, t);
        color = over(vec4(mix(vec3(.62, .57, .50), vec3(.50, .43, .34), u_night) * (.55 + .7 * h.y), 1.) * on, color);
      }
      return color;
    }

    vec4 scene(vec2 p) {
      // The ground shakes a little when the wall falls.
      float shock = u_after < 0. ? 0. : smoothstep(0., .2, u_after) * exp(-u_after * 2.6);
      p += (vec2(noise(vec2(u_time * 27., 1.)), noise(vec2(u_time * 23., 5.))) - .5) * 5. * shock * u_size.x / 2880.;

      vec4 rock = dark(texture(plate, p / u_size, -.5)), open = dark(layer(tunnel, p, u_band));
      vec2 m = metres(p, CUT);
      float away = abs(m.y - axis(m.x)), pixel = u_size.x / 2880.;
      // The border is hard inside the tunnel, where the shield hides it, and soft on
      // the rock around it, where only the light is different.
      float soft = mix(128., 1.5, smoothstep(5.2, 4.5, away)) * pixel;
      float dug = max(smoothstep(soft, -soft, p.x - u_seam.x), smoothstep(-soft, soft, p.x - u_seam.y));
      float rows = (p.y - u_band.y) / u_band.w, edge = smoothstep(0., .08, rows) * smoothstep(1., .92, rows);
      // Behind the front of the dust the tunnel is ready and the machines are gone.
      float passed = smoothstep(u_passed + SOFT, u_passed - SOFT, abs(m.x - u_mid));
      dug = max(dug, passed);
      vec4 c = mix(rock, open, dug * edge);
      // The machines have strong lamps. Where the light of both falls on the same
      // rock, it adds up.
      float still = u_here * (1. - passed);
      if (still > 0.) {
        vec3 light = exp2(change(leftLight, p, u_leftLightAt)) + exp2(change(rightLight, p, u_rightLightAt)) - 1.;
        vec3 stops = log2(max(light, .02)) * still;
        // By night the lamps shine from another side than the moon. They fill its
        // shadows, and the rock loses the blue that it has there.
        float on = u_night * .6 * pow(clamp(stops.g * .2, 0., 1.), .7) * (1. - dug * smoothstep(5.2, 4.5, away));
        if (on > 0.) {
          float reach = 1.4 * u_lens.x / -u_eye.y, level = log2(reach * float(textureSize(plate, 0).x) / u_size.x);
          vec4 around = vec4(0);
          for (int i = 0; i < 4; i++) around += textureLod(plate, (p + reach * (vec2(i % 2, i / 2) - .5)) / u_size, level) * .25;
          vec3 near = dark(around).rgb, grey = vec3(.3, .59, .11);
          c.rgb = mix(c.rgb, near * mix(dot(c.rgb, grey) / max(dot(near, grey), .004), 1., .4), on);
        }
        c.rgb = relit(c.rgb, stops);
      }

      // Each lamp lights its own part of the rock, dim at first.
      float power = 0.;
      for (int i = 0; i < 5; i++) {
        float from = i == 0 ? 1. : smoothstep(-1.5, 1.5, m.x - (u_cracks[max(i - 1, 0)] + u_cracks[i]) * .5);
        float to = i == 4 ? 1. : smoothstep(1.5, -1.5, m.x - (u_cracks[i] + u_cracks[min(i + 1, 4)]) * .5);
        power += u_lamp[i] * from * to;
      }
      if (power > .001) {
        vec3 lit = c.rgb + layer(glow, p, u_glow).rgb * power * mix(1.2, 1., u_night) * mix(vec3(1., .72, .46), vec3(1), smoothstep(.2, .9, power)) * (1. - smoothstep(4.3, 4.15, away) * dug);
        c.rgb = mix(lit, .8 + .2 * (1. - exp((.8 - lit) / .2)), step(.8, lit)); // the brightest rock keeps its shape
      }

      // The train, and the light of its lamps on the way in front of it.
      if (u_done > 0.) {
        float ahead = metres(p, 1.).x - u_nose, inner = smoothstep(4.2, 3.6, away) * smoothstep(u_mouth - 1., u_mouth, m.x) * passed * u_done;
        c.rgb = relit(c.rgb, vec3(1., .95, .85) * inner * smoothstep(-1.5, 5., ahead) * mix(.55, 1.5, smoothstep(3., -2.5, m.y - axis(m.x))) * exp(-max(ahead, 0.) / 10.));
      }
      vec4 car = coach(p) * u_shown * (m.x > u_mouth ? passed : 1.);
      c = over(vec4(car.rgb, 1.) * car.a, c);

      if (u_here > 0.) {
        c = over(dark(layer(left, p, u_leftAt)) * still, c);
        c = over(dark(layer(right, p, u_rightAt)) * still, c);
        // The last wall breaks between the two heads.
        if (u_falling.y > 0.) c = over(dark(frames(fall, (p - u_fallAt.xy) / u_fallAt.zw, u_fallGrid, u_falling.x)) * u_falling.y * still, c);
        c = over(dark(frames(leftHead, (p - u_leftHeadAt.xy) / u_leftHeadAt.zw, vec2(u_frames, 1.), u_turn)) * still, c);
        c = over(dark(frames(rightHead, (p - u_rightHeadAt.xy) / u_rightHeadAt.zw, vec2(u_frames, 1.), u_turn)) * still, c);
        c = over(chips(m, u_faces.x, 1., u_digging.x) * still * c.a, c);
        c = over(chips(m, u_faces.y, -1., u_digging.y) * still * c.a, c);
      }

      // Every lamp has a small bright middle and a soft edge, like in a photograph.
      for (int i = 0; i < 5; i++) {
        float r = length(p - vec2(u_spots[2 * i], u_spots[2 * i + 1])) / pixel, on = u_lamp[i];
        if (on < .01 || r > 90.) continue;
        float shine = smoothstep(7., 3.5, r) + .42 * exp(-r * r / 160.) + mix(.07, .2, u_night) * exp(-r / 22.);
        c.rgb += mix(vec3(.95, .52, .20), vec3(1., .93, .78), smoothstep(.35, .9, on)) * shine * smoothstep(0., .5, on) * mix(.75, 1., smoothstep(.35, .9, on)) * (1. - c.rgb * .7) * c.a;
      }

      // The signal at the mouth is red until the tunnel is ready.
      if (u_signal.z > 0.) {
        vec2 at = mix(u_signal.xy, u_signal.zw, step(.5, u_go));
        float r = length(p - at) / pixel;
        vec3 shine = mix(vec3(1., .13, .07), vec3(.25, 1., .55), step(.5, u_go));
        c.rgb += shine * (smoothstep(3.6, 2., r) + .32 * exp(-r * r / 60.) * mix(.5, 1., u_night)) * c.a;
      }
      c = over(cloudy(m) * rock.a, c);
      return vec4(min(c.rgb, vec3(c.a)), c.a);
    }`.replaceAll("SOFT", SOFT.toFixed(2)).replaceAll("LIFT", LIFT.toFixed(3));

  function mount(host) {
    const { pull, scene, still } = window.Site;
    const { views, train, fall, dust, frames, stops: STOPS } = window.Site.data.tunnel;
    const section = host.closest("section");
    const find = (name) => section.querySelector(`[data-tunnel-${name}]`);
    const start = find("start");
    const range = find("range");
    const hand = find("hand");
    const pick = find("pick");
    const box = find("answer");
    const lamps = [...host.querySelectorAll("[data-tunnel-lamp]")];
    const numbers = [...section.querySelectorAll("[data-tunnel-number]")];
    const names = [...host.querySelectorAll("[data-tunnel-name]")];

    const state = { dug: 0, after: -1, running: false, picked: -1, lamps: FINDINGS.map(() => false) };
    const glow = FINDINGS.map(() => 0);
    let first = still() ? 0 : 2; // seconds of the short start that nobody has to press
    let speed = 0;
    let turn = 0;
    let nose = 0;
    let gone = false;
    let closing = 0;
    let before = -1; // how long ago the wall had fallen when somebody pressed "Dig again"
    let held = null;
    let said = "";

    const pictures = Object.fromEntries(Object.entries(views).map(([name, view]) => {
      const file = (part, size = "") => `${name}-${part}{light}${size}.webp`;
      return [name, {
        ...view,
        focus: [0.5, 1],
        images: {
          plate: file("", "{size}"), tunnel: file("open-", "{size}"), glow: file("glow-"), left: file("left-"), right: file("right-"), leftLight: file("left-light-"), rightLight: file("right-light-"),
          leftHead: file("left-head-"), rightHead: file("right-head-"), train: file("train-"), fall: "fall-{light}.webp", dust: "dust-{light}.webp",
        },
        data: { band: view.band, glow: view.glow, lens: view.lens, eye: view.eye, mid: view.mid, mouth: view.mouth, cracks: view.cracks, spots: view.lamps.flat(), signal: view.signal || [0, 0, 0, 0], frames, stops: STOPS, row: train.row, long: train.long, cars: train.cars, fallAt: view.fall, fallGrid: fall.grid, dustAt: dust.at, dustGrid: dust.grid },
        marks: Object.fromEntries(view.lamps.map((at, i) => [`lamp${i + 1}`, at])),
      }];
    }));

    const zero = [0, 0, 1, 1];
    const live = scene(host, {
      views: pictures, shader, tick,
      ready: () => (still() ? tick(0) : live.start()),
      values: { seam: [0, 0], faces: [0, 0], digging: [0, 0], lamp: glow, done: 0, here: 1, passed: -SOFT, falling: [0, 0], dusty: [0, 0], turn: 0, after: -1, nose: -999, shown: 1, go: 0, leftAt: zero, rightAt: zero, leftHeadAt: zero, rightHeadAt: zero, leftLightAt: zero, rightLightAt: zero },
    });
    if (!live) return false;

    const axis = (x) => -0.012 * (Math.hypot(x - live.view.mid, 8) - 8);

    // Pixels in the picture for a point in metres.
    function spot(x, y, z) {
      const { lens: [far, cx, cy], eye } = live.view;
      return [cx + ((x - eye[0]) * far) / (y - eye[1]), cy - ((z - eye[2]) * far) / (y - eye[1])];
    }

    // Half of what the picture shows, in metres, and a little more.
    const beyond = () => (live.view.size[0] / live.view.lens[0]) * -live.view.eye[1] * 0.75;

    // Where the train waits, with its nose in front of the left mouth. On a phone
    // that is outside of the picture.
    const waiting = () => (live.view.mouth > -90 ? live.view.mouth - 3 : live.view.mid - beyond());

    function place() {
      const { view, values } = live;
      const now = faces(view, state.dug);
      const parked = [view.start[0] + view.parked, view.start[1] - view.parked];
      const metre = view.lens[0] / -view.eye[1];
      const move = ([x, y, width, height], side) => [x + (now[side] - parked[side]) * metre, y - (axis(now[side]) - axis(parked[side])) * metre, width, height];
      const { after } = state;
      // While the rock closes, the dust and the train of the last run fade.
      const past = closing > 0 ? before + CLOSE - closing : after;
      const fading = closing > 0 ? smooth(0, CLOSE, closing) : 1;
      const shown = closing > 0 ? smooth(0, 1, Math.abs((2 * closing) / CLOSE - 1)) : 1;
      Object.assign(values, {
        faces: now, turn, nose, after: after < 90 ? after : -1, lamp: glow,
        here: after < 0 ? 1 : 1 - smooth(4.2, 4.6, after),
        passed: closing > 0 ? Math.min(passed(before) + SOFT, beyond() * 0.75) * fading - SOFT : passed(after),
        shown,
        done: past < LEAVE ? 0 : closing > CLOSE / 2 ? shown : after < 0 ? 0 : 1,
        falling: [moment(fall.times, past + 0.1), past < 0 || past > 4 ? 0 : smooth(0, 0.08, past) * fading],
        dusty: [moment(dust.times, past - PUFF), smooth(PUFF, PUFF + 0.12, past) * (1 - smooth(dust.times.at(-1) - 0.6, dust.times.at(-1), past - PUFF)) * fading],
        go: after >= LEAVE ? 1 : 0,
        seam: [spot(now[0] - 5, -1.8, 0)[0], spot(now[1] + 5, -1.8, 0)[0]],
        leftAt: move(view.left, 0), leftHeadAt: move(view.leftHead, 0), leftLightAt: move(view.leftLight, 0),
        rightAt: move(view.right, 1), rightHeadAt: move(view.rightHead, 1), rightLightAt: move(view.rightLight, 1),
      });
      names.forEach((name, i) => {
        const [x, y] = spot(now[i] + (i ? 5 : -5), 0, axis(now[i]) - 5.2);
        const at = live.spot(x, y);
        const half = name.offsetWidth / 2 + 8;
        name.style.transform = `translate(${clamp(at.x, half, host.clientWidth - half).toFixed(1)}px, ${at.y.toFixed(1)}px) translateX(-50%)`;
        name.classList.toggle("is-gone", after >= 0);
      });
    }

    function tell() {
      const { title, text } = answer(state);
      const words = `${title} ${text} ${label(state)} ${state.lamps} ${state.picked}`;
      if (words === said) return;
      said = words;
      box.replaceChildren(Object.assign(document.createElement("strong"), { textContent: title }), ` ${text}`);
      start.textContent = label(state);
      range.setAttribute("aria-valuetext", `${state.lamps.filter(Boolean).length} of 5 problems found`);
      lamps.forEach((lamp, i) => {
        lamp.disabled = !state.lamps[i];
      });
      [lamps, numbers].forEach((set) => set.forEach((one, i) => one.setAttribute("aria-pressed", String(state.picked === i))));
      // When all five are bright, five numbers take the place of the slider.
      const ready = state.after >= 0 && checked(state.after) === FINDINGS.length;
      host.classList.toggle("is-ready", ready);
      if (pick.hidden === ready) {
        const held = document.activeElement === range;
        pick.hidden = !ready;
        hand.hidden = ready;
        if (held) numbers[0].focus({ preventScroll: true });
      }
    }

    function set(dug) {
      state.dug = clamp(dug, 0, 1);
      state.lamps = state.after >= 0 ? FINDINGS.map(() => true) : found(live.view, state.dug);
      if (state.picked >= 0 && !state.lamps[state.picked]) state.picked = -1;
      if (state.dug > 0.999 && state.after < 0) {
        Object.assign(state, { dug: 1, after: still() ? 99 : 0, running: false, picked: -1, lamps: FINDINGS.map(() => true) });
        held = null;
        speed = 0;
      }
      range.value = String(Math.round(state.dug * 100));
      tell();
    }

    function again() {
      closing = still() ? 0 : CLOSE;
      before = state.after;
      Object.assign(state, { after: -1, running: false, picked: -1 });
      gone = false;
      speed = 0;
      first = 0;
      set(0);
    }

    function dig(seconds, ease) {
      if (held) {
        const wanted = clamp(held.dug + held.move, 0, 1);
        speed = (wanted - state.dug) * 9;
        set(state.dug + (wanted - state.dug) * ease(11));
        return true;
      }
      if (state.running) {
        if (still()) set(1);
        else {
          const cruise = Math.min(1.2 / DIG, Math.sqrt(Math.max(1 - state.dug, 0) * 0.22) + 0.03);
          speed += (cruise - speed) * ease(2.4);
          set(state.dug + speed * seconds);
        }
        return true;
      }
      if (first > 0) {
        first -= seconds;
        speed += ((first > 0.7 ? TRY / 1.3 : 0) - speed) * ease(4);
        set(state.dug + speed * seconds);
        return true;
      }
      speed *= 1 - ease(5);
      if (speed < 1e-4) speed = 0;
      return speed > 0;
    }

    function finish(seconds) {
      state.after += seconds;
      if (state.after > LEAVE) {
        nose += seconds * FAST * smooth(LEAVE, LEAVE + 2.2, state.after);
        if (nose > live.view.mid + beyond() + train.long * COACHES) gone = true;
      }
      if (gone) state.after = 99;
      tell();
    }

    function tick(seconds) {
      const quick = still();
      const ease = (k) => (quick ? 1 : 1 - Math.exp(-seconds * k));
      let moving = closing > 0;
      closing = quick ? 0 : clamp(closing - seconds, 0, CLOSE);
      if (state.after < 0) {
        moving = dig(seconds, ease) || moving;
        if (closing <= CLOSE / 2) nose = waiting();
        else nose += seconds * FAST * smooth(LEAVE, LEAVE + 2.2, before);
      } else if (state.after < 90) {
        if (quick) state.after = 99;
        else finish(seconds);
        tell();
        moving = true;
      }
      // With less motion the train simply stands in the tunnel at the end.
      if (state.after >= 90 && !gone) nose = live.view.mid - 12;
      const work = state.after >= 0 ? 0 : clamp(Math.abs(speed) * 7, 0, 1);
      turn = (turn + work * seconds * frames * 0.62) % frames;
      live.values.digging = live.values.digging.map((now) => (Math.abs(work - now) < 0.004 ? work : now + (work - now) * ease(work > now ? 3 : 1.1)));
      if (live.values.digging[0] > 0) moving = true;
      const bright = state.after < 0 ? 0 : checked(state.after);
      glow.forEach((now, i) => {
        const wanted = !state.lamps[i] ? 0 : i < bright ? 1 : 0.3;
        glow[i] = Math.abs(wanted - now) < 0.004 ? wanted : now + (wanted - now) * ease(7);
        if (glow[i] !== wanted) moving = true;
      });
      place();
      return moving;
    }

    start.addEventListener("click", () => {
      first = 0;
      if (state.after >= 0) again();
      else {
        state.running = !state.running;
        state.picked = -1;
        tell();
      }
      live.start();
    });

    range.addEventListener("input", () => {
      const wanted = Number(range.value) / 100;
      if (state.after >= 0) again();
      first = 0;
      state.running = false;
      speed = still() ? 0 : 0.12;
      set(wanted);
      live.start();
    });

    [lamps, numbers].forEach((set) => set.forEach((one, i) => one.addEventListener("click", () => {
      state.picked = state.picked === i ? -1 : i;
      tell();
    })));

    // Which of the two machines is at this point of the picture, or -1.
    const machine = (at) => (state.after >= 0 ? -1 : ["leftAt", "rightAt"].findIndex((key) => {
      const [x, y, width, height] = live.values[key];
      return at.x > x - 40 && at.x < x + width + 40 && at.y > y - 50 && at.y < y + height + 70;
    }));
    host.addEventListener("pointermove", (event) => host.classList.toggle("is-near", machine(live.point(event)) >= 0));

    pull(host, live, {
      start(at) {
        const side = machine(at);
        if (side < 0) return false;
        state.running = false;
        first = 0;
        held = { x: at.x, dug: state.dug, move: 0, side };
        tell();
        return true;
      },
      move({ x }) {
        if (!held) return;
        const { view } = live;
        const way = (faces(view, 1)[held.side] - view.start[held.side]) * (view.lens[0] / -view.eye[1]);
        held.move = (x - held.x) / way;
      },
      end() {
        held = null;
      },
    });

    new ResizeObserver(() => live.view && live.values.leftAt !== zero && place()).observe(host);
    [start, range].forEach((control) => { control.disabled = false; });
    tell();
    return true;
  }

  if (typeof window !== "undefined") window.Site.figure("tunnel", mount);
  if (typeof module !== "undefined") module.exports = { FINDINGS, NAMES, TRY, answer, checked, faces, found, label, moment, passed, stops };
})();

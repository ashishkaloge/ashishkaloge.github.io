// The last screen of the home page. A mountain lake that can be let down. The
// picture is the dry land, and the shader draws the water on it for any level,
// because a map holds the height of the ground in every pixel. The pale lines
// come from the same map, so they are true contour lines, one every 3 metres.
(function () {
  "use strict";

  const FULL = 33; // height of the water when the lake is full, in metres
  const LOW = 13; // where it stops, with four old shore lines on every letter
  const STEP = 3; // metres between two old shore lines
  const STANDS = 23; // below this level the name can be read as islands
  const HIDDEN = 26; // above this one it is under water again
  const WEIGHT = 1.4; // how fast the water follows the float, per second
  const DIP = 5.5; // metres that the water wants to sink by itself on arrival
  const BREATH = 2.3; // for so many seconds, so that the first tops come out for a moment

  const PULL = "Pull the orange float down.";
  const NAME = "My name. Each pale line is where the water stood before. A map draws a hill in the same way, and the line is called a contour.";

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  // The water is heavy. It speeds up slowly and comes to rest without swinging.
  function follow(water, target, seconds) {
    const steps = Math.max(1, Math.ceil(seconds / 0.017));
    const dt = seconds / steps;
    let { level, speed } = water;
    for (let i = 0; i < steps; i += 1) {
      speed += (WEIGHT * WEIGHT * (target - level) - 2 * WEIGHT * speed) * dt;
      level += speed * dt;
    }
    if (Math.abs(target - level) < 0.004 && Math.abs(speed) < 0.004) return { level: target, speed: 0 };
    return { level, speed };
  }

  // Wet ground dries from the top down, a few seconds behind the water.
  function dry(damp, level, seconds) {
    const rest = level + 0.7;
    return damp <= rest ? rest : rest + (damp - rest) * Math.exp(-seconds / 4.5);
  }

  // The text keeps its state between the two marks, so it does not flicker.
  function stands(level, before) {
    if (level <= STANDS) return true;
    if (level >= HIDDEN) return false;
    return before;
  }

  function lower(level) {
    const metres = Math.round(FULL - level);
    if (metres < 1) return "Full";
    return `${metres} ${metres === 1 ? "metre" : "metres"} lower`;
  }

  // From metres to a pixel of the picture. `camera` has three rows of four
  // numbers. The last value is the distance.
  function project(camera, [x, y, z]) {
    const [u, v, w] = [0, 4, 8].map((row) => camera[row] * x + camera[row + 1] * y + camera[row + 2] * z + camera[row + 3]);
    return [u / w, v / w, w];
  }

  // The float slides down a boat ramp with the shore and always lies on the
  // water. The last value is its size against the place where it was drawn.
  function afloat({ camera, ramp: [from, to], home }, target, level) {
    const down = (FULL - Math.min(target, level)) / (FULL - LOW);
    const [x, y, far] = project(camera, [from[0] + (to[0] - from[0]) * down, from[1] + (to[1] - from[1]) * down, level]);
    return [x, y, project(camera, home)[2] / far];
  }

  const logic = { BREATH, DIP, FULL, HIDDEN, LOW, NAME, PULL, STANDS, STEP, afloat, dry, follow, lower, project, stands };
  if (typeof module !== "undefined") module.exports = logic;
  if (typeof window === "undefined") return;

  const { figure, pull, scene, still } = window.Site;
  const { views } = window.Site.data.lake;

  const shader = `
    uniform sampler2D plate, ground, front, posts, low, full, boat, image;
    uniform mat3 u_ray;
    uniform vec3 u_eye, u_float, u_moon, u_mist;
    uniform vec4 u_boat, u_image, u_front, u_lantern;
    uniform vec2 u_home;
    uniform float u_level, u_damp, u_words[6], u_lamps[32];

    const float SHARE[5] = float[5](.24, .28, .22, .16, .10);

    vec3 square(vec3 c) { return c * c; }

    // Height of the ground in metres, 1 where it is bare and can carry a line, how
    // much of the place stands out of the water, and 1 where one thing ends and
    // another one far behind it begins, so that nothing may be drawn between them.
    vec4 soil(vec2 at) {
      ivec2 size = textureSize(ground, 0);
      vec2 p = at * vec2(size) - .5, f = fract(p);
      ivec2 a = ivec2(floor(p));
      vec4 z, bare, part = vec4((1. - f.x) * (1. - f.y), f.x * (1. - f.y), (1. - f.x) * f.y, f.x * f.y);
      for (int i = 0; i < 4; i++) {
        vec3 c = texelFetch(ground, clamp(a + ivec2(i & 1, i >> 1), ivec2(0), size - 1), 0).rgb * 255.;
        z[i] = 4. + (c.r * 256. + c.g) / 16. * .02;
        bare[i] = c.b / 255.;
      }
      vec2 low = min(z.xy, z.zw), high = max(z.xy, z.zw), near = step(.5, f);
      float jump = smoothstep(3.5, 6., max(high.x, high.y) - min(low.x, low.y));
      float one = mix(mix(z.x, z.y, near.x), mix(z.z, z.w, near.x), near.y);
      return vec4(mix(dot(z, part), one, jump), dot(bare, part), dot(step(vec4(u_level), z), part), jump);
    }

    // The words always stand on empty sky, because the mist opens around them. It
    // ends softly (u_mist.x), and sooner (u_mist.y) above the letters (from u_mist.z).
    float open(vec2 p) {
      float drift = 1. + 1.5 * (cloud(p * vec2(.0026, .0050) + vec2(u_time * .010, 0.)) - .5), clear = 1.;
      float low = mix(u_mist.x, u_mist.y, smoothstep(0., .1 * u_size.x, p.x - u_mist.z));
      for (int i = 0; i < 6; i += 2) {
        vec2 away = max(p - vec2(u_words[i], u_words[i + 1]), 0.) / vec2(3. * u_mist.x, low);
        clear *= smoothstep(.08, 1.1, length(away) * drift);
      }
      return clear;
    }

    // Slope of the small waves that a light wind pushes over the lake. They are
    // plain waves of twelve lengths that come in groups. Those that turn away from
    // the wind are weaker, and those that are finer than a pixel fade out.
    vec2 waves(vec2 q, vec2 across, vec2 up) {
      vec2 slope = vec2(0);
      float size = 23., turn = 0.;
      q += (vec2(noise(q * .011), noise(q * .011 + 9.)) - .5) * 22.;
      for (int i = 0; i < 12; i++) {
        turn = fract(turn + .618);
        float off = (turn - .5) * 2.5, to = off - 1.1, k = 6.2832 / size;
        vec2 way = vec2(cos(to), sin(to));
        float fine = (abs(dot(across, way)) + abs(dot(up, way))) / size;
        float group = .9 + .8 * sin(dot(q, vec2(way.y + .4 * way.x, .5 * way.y - way.x)) * k * .19 + turn * 90.) * sin(dot(q, way) * k * .11 - u_time * .35 + turn * 60.);
        slope += way * cos(dot(q, way) * k - sqrt(9.81 * k) * u_time + turn * 40.) * smoothstep(.55, .18, fine) * group * (.25 + 1.15 * cos(off) * cos(off));
        size *= .82;
      }
      return slope;
    }

    // How much light from a direction the small slopes of the water throw to the eye.
    float glint(vec3 view, vec3 to, vec2 tilt, float rough) {
      vec3 h = normalize(view + to);
      vec2 slope = -h.xy / h.z - tilt;
      return exp(-dot(slope, slope) / (2. * rough * rough)) * (.02 + .98 * pow(1. - max(dot(h, view), 0.), 5.));
    }

    // A lamp draws a line of light over the water, towards the eye.
    float streak(vec3 view, vec3 to, vec2 tilt) {
      float away = dot(to, to);
      return 14. / (away + 9.) * glint(view, to / sqrt(away), tilt * 2., .085);
    }

    vec4 scene(vec2 p) {
      vec2 at = p / u_size;
      vec4 land = texture(plate, at, -.6);
      vec3 dry = square(land.rgb / max(land.a, .004));
      vec4 here = soil(at);
      float z = here.x;

      // Where the line of sight meets the water, in metres.
      vec3 ray = u_ray * vec3(p, 1.);
      vec3 spot = u_eye + ray * (u_level - u_eye.z) / ray.z;
      vec3 view = -normalize(ray);
      vec2 across = dFdx(spot.xy), up = dFdy(spot.xy);

      float swell = .06 * sin(u_time * 1.2 + noise(spot.xy * .05) * 12.) + .10 * (noise(spot.xy * .11 + vec2(u_time * .4, -u_time * .3)) - .5);
      float depth = u_level + swell - z;
      float soft = max(fwidth(z), .02);

      // Wet ground is dark and dries in patches from the top. The old shore lines stay pale.
      float grain = cloud(spot.xy * .09) - .5;
      float wet = smoothstep(u_damp + .5, u_damp - 1.2, z + grain * 3.) * smoothstep(${(FULL + 0.6).toFixed(1)}, ${(FULL + 0.2).toFixed(1)}, z) * (.6 + .4 * here.y);
      vec3 shown = dry * mix(vec3(1.), vec3(.43, .40, .38), wet);
      float q = (${FULL.toFixed(1)} - z) / ${STEP.toFixed(1)};
      float off = abs(q - round(q)) * ${STEP.toFixed(1)};
      float wide = max(.15, soft * .6);
      float line = smoothstep(wide * 1.6, wide * .5, off) * step(.5, q) * smoothstep(.55, 1., here.y) * smoothstep(2.4, .8, soft) * (1. - here.w);
      line *= .5 + .5 * smoothstep(.28, .55, cloud(spot.xy * .06));
      float lit = clamp(dot(sqrt(dry), vec3(.3, .5, .2)) * 1.5, 0., 1.);
      shown = mix(shown, mix(vec3(.88, .84, .74), vec3(.66, .76, .92), u_night) * lit * lit, line * mix(.8, .55, wet));

      // The wind draws long, soft bands of rougher water over the lake.
      mat2 wind = mat2(.45, .89, -.89, .45);
      vec2 along = wind * spot.xy;
      float gust = smoothstep(.30, .70, cloud(along * vec2(.0030, .0105) + vec2(-u_time * .012, 0.)));
      float calm = smoothstep(.07, .0, abs(cloud(along * vec2(.0022, .0078) + vec2(3.7 - u_time * .003, 1.3)) - .5));
      vec2 tilt = waves(spot.xy, across, up) * mix(.013, .034, gust) * (1. - .6 * calm);
      vec3 plane = normalize(vec3(-tilt, 1.));

      // What the water mirrors. Each slope looks at another height, so the hills are drawn out downwards.
      vec4 hills = vec4(0);
      float reach = mix(30., 13., smoothstep(700., 2400., distance(spot, u_eye)));
      for (int i = 0; i < 5; i++) {
        float n = float(i) - 1.6;
        vec2 to = (p + vec2(tilt.x * 90., tilt.y * 260. + n * reach * (.8 + .4 * gust))) / u_size;
        hills += mix(texture(full, to, .5), texture(low, to, .5), smoothstep(${(LOW + 7).toFixed(1)}, ${(LOW + 0.5).toFixed(1)}, u_level)) * SHARE[i];
      }
      float slant = clamp(dot(plane, view), .03, 1.);
      float shine = .02 + .98 * pow(1. - slant, 5.);
      vec3 pale = mix(vec3(1.10, 1.14, 1.16), vec3(.15, .22, .32), u_night);
      vec3 sky = mix(pale, mix(vec3(.75, 1.86, 2.64), vec3(.02, .22, .90), u_night), view.z);
      sky += mix(sky, pale, .65) * clamp(-tilt.y * 3.6, -.7, .8);
      vec3 mirror = square(hills.rgb) + sky * (1. - hills.a);
      vec2 boatAt = (p - u_float.xy) / u_float.z + u_home;
      vec4 under = layer(image, boatAt + vec2(tilt.x * 30., tilt.y * 55.), u_image);
      mirror = mirror * (1. - under.a) + square(under.rgb) * 2.2;

      vec3 through = exp(-vec3(1.9, .95, .88) * max(depth, 0.));
      vec3 body = square(mix(vec3(.030, .222, .226), vec3(.036, .094, .150), u_night)) * (1. - .22 * (gust - .5) + .07 * calm + tilt.y * 3.);
      body *= 1. - .45 * layer(boat, boatAt - vec2(9., -5.), u_boat).a;
      vec3 water = shown * mix(vec3(.60, .74, .70), vec3(.5, .55, .6), u_night) * through + body * (1. - through);
      water = mix(water, mirror, shine * mix(1.05, .93, gust) * (1. + .12 * calm));

      // The moon stands low behind the hills on the left, and every lamp draws a line towards the eye.
      if (u_night > .5) {
        float sparkle = .55 + .9 * noise(spot.xy * vec2(.55, .4) + vec2(u_time * 1.1, -u_time * .8));
        water += vec3(.66, .77, .92) * glint(view, u_moon, tilt * 1.6, .085) * sparkle * 1.3;
        vec3 sight = u_ray * vec3(u_float.xy, 1.);
        vec3 raft = u_eye + sight * (u_level - u_eye.z) / sight.z;
        float lamps = streak(view, raft + u_lantern.xyz - spot, tilt) * u_lantern.w;
        for (int i = 0; i < 32; i += 4) lamps += streak(view, vec3(u_lamps[i], u_lamps[i + 1], u_lamps[i + 2]) - spot, tilt) * u_lamps[i + 3];
        water += vec3(1., .72, .42) * lamps * sparkle;
      }

      // Small waves run up the shore and break in a thin pale line.
      float lap = sin(depth * 6.5 + u_time * 1.7 + noise(spot.xy * .06) * 14.) * .5 + .5;
      float surf = smoothstep(.9, .05, depth) * smoothstep(.55, 1., lap) * smoothstep(.30, .62, noise(spot.xy * .16 + vec2(u_time * .16, 4.)));
      surf = max(surf, smoothstep(.22, .0, depth) * .55);
      water = mix(water, mix(vec3(.62, .68, .66), vec3(.10, .135, .19), u_night), surf * .42 * smoothstep(.45, .9, here.y));

      float covered = mix(smoothstep(.9, .5, here.z), smoothstep(-.5, .5, depth / soft), smoothstep(.55, .95, here.y) * (1. - here.w));
      vec3 c = sqrt(max(mix(shown, water, covered), 0.));

      // The trees and the jetty between the eye and the lake, as far as they stand out of the water.
      vec4 ahead = layer(front, p, u_front);
      float top = 4. + texture(posts, (p - u_front.xy) / u_front.zw).r * 255. / 8.;
      ahead *= smoothstep(-.35, .35, top - u_level - swell);
      return over(layer(boat, boatAt, u_boat), over(ahead, vec4(c, 1.)) * land.a * open(p));
    }`;

  function mount(host) {
    const section = host.closest("section");
    const [words, desk, range, value, fill, handle] = ["words", "desk", "range", "value", "fill", "float"].map((name) => section.querySelector(`[data-lake-${name}]`));
    const title = section.querySelector("h2");
    let water = { level: FULL, speed: 0 };
    let damp = FULL;
    let target = FULL;
    let named = false;
    let dip = -1; // seconds since the water began to move by itself
    let used = false;
    let held = null;
    let room = null; // right bottom corners of the words, in the picture
    let wide = false; // whether the mist is open for the longer sentence

    const pictures = Object.fromEntries(Object.entries(views).map(([name, view]) => {
      const { size, focus, camera, ray, eye, boat, image, front, moon, lamps, lantern, home } = view;
      const images = { plate: `${name}-{light}{size}.webp`, front: `${name}-front-{light}{size}.webp`, ground: `${name}-ground-raw.webp`, posts: `${name}-posts-raw.webp` };
      for (const [key, file] of Object.entries({ low: "low", full: "full", boat: "float", image: "image" })) images[key] = `${name}-${file}-{light}.webp`;
      return [name, { ...view, size, focus, images, data: { ray, eye, boat, image, front, moon, lamps, lantern, home: project(camera, home).slice(0, 2) } }];
    }));
    const live = scene(host, { views: pictures, shader, values: { level: FULL, damp: FULL, float: [0, 0, 1], words: [0, 0, 0, 0, 0, 0], mist: [100, 100, 0] }, tick, ready: begin });
    if (!live) {
      rest();
      return false;
    }

    // The longer sentence stands unseen in the same place, so that nothing moves
    // when it comes.
    const longer = words.cloneNode(true);
    longer.className = "lead lake__place";
    longer.removeAttribute("role");
    longer.removeAttribute("data-lake-words");
    longer.setAttribute("aria-hidden", "true");
    words.after(longer);

    words.textContent = PULL;
    range.value = FULL - LOW; // a browser that comes back may remember another place
    range.disabled = true;
    desk.hidden = false;
    live.canvas.addEventListener("webglcontextlost", rest);

    // Without the live picture the still one shows the low lake and the answer.
    function rest() {
      host.querySelectorAll("[data-lake-full]").forEach((source) => source.remove());
      words.textContent = NAME;
      handle.hidden = true;
      desk.hidden = true;
    }

    function begin() {
      range.disabled = false;
      handle.hidden = false;
      const sizes = new ResizeObserver(measure);
      [host, title, longer].forEach((part) => sizes.observe(part));
      place();
      if (still()) return;
      new IntersectionObserver((entries, watch) => {
        if (!entries.at(-1).isIntersecting) return;
        watch.disconnect();
        if (!used) dip = 0;
        live.start();
      }, { threshold: 0.55 }).observe(host);
    }

    function place() {
      if (!live.view) return;
      const [x, y, size] = afloat(live.view, target, water.level);
      const spot = live.spot(x, y);
      live.values.float = [x, y, size];
      live.values.level = water.level;
      live.values.damp = damp;
      handle.style.translate = `${spot.x.toFixed(1)}px ${spot.y.toFixed(1)}px`;
      if (!used) handle.style.setProperty("--nudge", `${Math.min(0, host.clientWidth - 56 - spot.x).toFixed(1)}px`);
    }

    // Where the words end, seen in the picture. The mist follows them.
    function measure() {
      const at = host.getBoundingClientRect();
      if (!live.view || !at.width) return;
      const { x, y, scale } = live.frame;
      const [left, top] = live.view.name;
      const first = !room;
      room = [title.firstChild, title.lastChild, wide ? longer : words].flatMap((part) => {
        const lines = document.createRange();
        lines.selectNodeContents(part);
        const { right, bottom } = lines.getBoundingClientRect();
        return [x + (right - at.left) / scale, y + (bottom - at.top) / scale];
      });
      const soft = clamp(at.width * 0.036, 20, 52) / scale;
      const free = top - y - (longer.getBoundingClientRect().bottom - at.top) / scale;
      live.values.mist = [soft, clamp(free / 1.5, 14 / scale, soft), left];
      if (first || still()) live.values.words = room;
      live.start();
    }

    // The mist opens as soon as the water goes down, so the longer sentence finds
    // its place empty when the name stands.
    function tell() {
      const now = stands(water.level, named);
      if (now !== named) {
        named = now;
        words.textContent = named ? NAME : PULL;
      }
      const free = named || target < HIDDEN;
      if (free === wide) return;
      wide = free;
      measure();
    }

    function settle() {
      water = { level: target, speed: 0 };
      damp = target + 0.7;
    }

    function go(level) {
      used = true;
      dip = -1;
      target = clamp(level, LOW, FULL);
      range.value = target - LOW;
      range.style.setProperty("--level", (target - LOW) / (FULL - LOW));
      range.setAttribute("aria-valuetext", lower(target));
      value.textContent = lower(target);
      section.toggleAttribute("data-used", true);
      section.toggleAttribute("data-low", target < FULL - 0.5);
      live.start();
    }

    function tick(seconds) {
      if (dip >= 0) {
        dip += seconds;
        target = dip < BREATH ? FULL - DIP : FULL;
        if (dip > BREATH) dip = -1;
      }
      if (still()) settle();
      else {
        water = follow(water, target, seconds);
        damp = Math.max(dry(damp, water.level, seconds), water.level);
      }
      if (room) live.values.words = live.values.words.map((value, i) => (still() ? room[i] : value + (room[i] - value) * (1 - Math.exp(-seconds * 3))));
      place();
      tell();
      return !still();
    }

    pull(host, live, {
      start(at, event) {
        const float = event.target.closest("[data-lake-float]");
        if (!float && event.pointerType !== "mouse") return false;
        held = { y: at.y, from: target, float, moved: false };
        return true;
      },
      move({ y }) {
        const [top, bottom] = [FULL, LOW].map((level) => afloat(live.view, level, level)[1]);
        const level = held.from - ((y - held.y) / (bottom - top)) * (FULL - LOW);
        if (Math.abs(level - held.from) > 0.6) held.moved = true;
        if (held.moved) go(level);
      },
      // Somebody who only presses the float still sees what is at the bottom, and
      // the next press brings the water back.
      end(at, event) {
        if (!held.moved && held.float && event.type === "pointerup") go(target > (FULL + LOW) / 2 ? LOW : FULL);
        held = null;
      },
    });
    range.addEventListener("input", () => go(LOW + Number(range.value)));
    fill.addEventListener("click", () => {
      go(FULL);
      range.focus({ preventScroll: true });
    });
    return true;
  }

  window.Site.lake = logic;
  figure("lake", mount);
})();

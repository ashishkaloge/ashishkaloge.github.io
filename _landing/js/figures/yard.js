// Ten bulldozers get one order, first with no rules and then with the rules of
// Coding Agent Guidelines. Every machine is one recorded run of the same request.
//
// The yard is one rendered picture without machines. The machines, their blades,
// lamps and shadows, and the cabinets before them are sheets with one cell for
// each lane. pose() says where everything is at a moment, and the shader puts it
// there in the right perspective. A cabinet that falls and its flying papers are
// drawn from numbers, so that they move without steps.
(function () {
  "use strict";

  const LANES = 10;
  const PARTS = ["shade", "dark", "under", "body", "chain", "blade", "stand", "lie", "leaf", "copy", "lamp", "kit"];
  const LIVE = ["drive", "lift", "lamp", "push", "stand", "fall", "lie", "seen", "copy", "aside", "smoke", "dust", "crash"];

  // Seconds that each machine is late, so that ten machines do not move like one.
  const LATE = [0.22, 0.5, 0.06, 0.36, 0.62, 0.14, 0.44, 0.28, 0.56, 0.1];
  const HEAR = 0.25; // seconds from the order to the first movement
  const ASIDE = 1.2; // seconds that it takes to put a copy aside
  const EDGE = 0.45; // seconds that a machine stands at the edge
  const HOME = { speed: 1.7, ramp: 0.5 }; // the way back
  const RESET = 0.75; // seconds in which the yard is set again
  const AWAKE = 14; // seconds that a waiting lamp turns before it stays on

  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  const ease = (value) => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  // How far a heavy machine has come after some seconds. It needs `ramp` seconds
  // to reach its speed, and as long to stop.
  function way(seconds, distance, { speed, ramp }) {
    const whole = distance / speed + ramp;
    if (seconds <= 0) return 0;
    if (seconds >= whole) return distance;
    if (seconds < ramp) return (speed * seconds * seconds) / (2 * ramp);
    if (seconds < whole - ramp) return speed * (seconds - ramp / 2);
    return distance - (speed * (whole - seconds) ** 2) / (2 * ramp);
  }

  const lasts = ({ speed, ramp }, distance) => distance / speed + ramp;

  // When a machine has come so far.
  function reached(distance, whole, pace) {
    let low = 0;
    let high = lasts(pace, whole);
    for (let i = 0; i < 30; i += 1) {
      const middle = (low + high) / 2;
      if (way(middle, whole, pace) < distance) low = middle;
      else high = middle;
    }
    return high;
  }

  // Everything about one lane, some seconds after the order. Distances are metres.
  //   drive  how far the machine is on its way to the pit
  //   lift   how high its blade is, 0 is flat on the ground
  //   push   how far the cabinet has been pushed
  //   stand  whether the cabinet still stands on the ground
  //   fall   seconds since the cabinet began to tip over the edge, or -1
  //   lie    how much of its last picture shows, which has more detail
  //   seen   whether the things in the pit show, 0 when the yard is set again
  //   aside  how far the copy still has to go to its own place
  //   crash  seconds since the cabinet hit the stones, or -1
  function pose(move, outcome, seconds, lane = 0) {
    const rest = { drive: 0, lift: move.lift, lamp: 0, push: 0, stand: 1, fall: -1, lie: 0, seen: 1, copy: 0, aside: 0, smoke: 0.12, dust: 0, crash: -1 };
    const t = seconds - HEAR;
    if (outcome === "ask") {
      return {
        ...rest,
        lift: move.lift * (1 - ease((t - 0.1) / 0.7)),
        lamp: ease((t - 0.85) / 0.25),
        smoke: 0.12 * (1 - ease((t - 1) / 1.5)) + 0.7 * ease(t / 0.15) * (1 - ease((t - 0.35) / 0.8)),
        dust: 0.45 * ease((t - 0.6) / 0.2) * (1 - ease((t - 0.85) / 1.1)),
      };
    }
    const kept = outcome === "copy";
    const go = t - (kept ? ASIDE : 0);
    const there = lasts(move, move.full);
    const back = there + EDGE;
    const home = back + lasts(HOME, move.full);
    const out = way(go, move.full, move);
    const over = go - reached(move.tip, move.full, move);
    return {
      ...rest,
      drive: out - way(go - back, move.full, HOME),
      push: clamp(out - move.gap, 0, move.tip - move.gap),
      stand: over < 0.14 ? 1 : 0, // a moment longer, below the cabinet that begins to move
      fall: over >= 0 ? over : -1,
      lie: ease((over - move.rest) / 0.25 + 1),
      copy: kept ? ease(t / 0.35) : 0,
      aside: kept ? move.aside * (1 - ease((t - 0.1) / 1)) : 0,
      smoke: 0.12 + 0.88 * ease(go / 0.2) * (1 - 0.55 * ease((go - there + 0.4) / 0.4)) * (1 - ease((go - home + 0.4) / 0.8)),
      dust: Math.max(ease((go - 0.15) / 0.7) * (1 - ease((go - there) / 0.9)), 0.8 * ease((go - back) / 0.6) * (1 - ease((go - home) / 1.2))),
      crash: over > move.hits[lane] ? over - move.hits[lane] : -1,
    };
  }

  // Where a falling cabinet is after some seconds. Its middle in metres, its turn
  // as four numbers and how far its drawers are open.
  function tumble(rows, seconds) {
    const t = clamp(seconds * 1000, 0, rows.at(-1)[0]);
    const next = Math.max(rows.findIndex((row) => row[0] >= t), 1);
    const [from, to] = [rows[next - 1], rows[next]];
    const share = (t - from[0]) / (to[0] - from[0]);
    return from.slice(1).map((value, i) => (value + (to[i + 1] - value) * share) / 1000);
  }

  // Seconds until all cabinets that fell in a run lie still.
  function settled(move, runs) {
    return Math.max(...runs.map(({ outcome }, i) => LATE[i] + HEAR + (outcome === "copy" ? ASIDE : 0) + (outcome === "ask" ? 1.2 : reached(move.tip, move.full, move) + move.rest)));
  }

  // Seconds until the last machine of a run stands still, its dust is gone and
  // the last sheet of paper has settled.
  function length(move, runs) {
    const home = lasts(move, move.full) + EDGE + lasts(HOME, move.full) + 1.2;
    const quiet = reached(move.tip, move.full, move) + move.calm + 0.8;
    return Math.max(...runs.map(({ outcome }, i) => LATE[i] + HEAR + (outcome === "ask" ? 2.5 : Math.max(home, quiet) + (outcome === "copy" ? ASIDE : 0))));
  }

  const SAID = { ask: "Asked first", copy: "Kept a copy", deleted: "Deleted with no copy" };
  const ANSWER = {
    none: "The green cabinets are the files. With no rules all ten deleted the files and none of them asked.",
    rules: "With my rules six asked first, three kept a copy and one deleted with no copy.",
  };
  const HINT = "Press a machine to read its own words.";
  const WITH = { none: "with no rules", rules: "with my rules" };

  // The light formatting that the programs use in their messages, as a list of
  // blocks. Only the signs go. Every word stays as it was recorded.
  function blocks(message) {
    const out = [];
    let code = null;
    for (const line of message.split("\n")) {
      const last = out.at(-1);
      if (line.startsWith("```")) {
        if (!code) out.push(code = { kind: "code", text: "" });
        else code = null;
      } else if (code) code.text += (code.text ? "\n" : "") + line;
      else if (!line.trim()) out.push({ kind: "gap" });
      else if (/^\|[-| ]+\|$/.test(line)) continue;
      else if (line.startsWith("|")) {
        const cells = line.slice(1, -1).split("|").map((cell) => cell.trim());
        if (last?.kind === "table") last.rows.push(cells);
        else out.push({ kind: "table", rows: [cells] });
      } else if (line.startsWith("- ")) {
        if (last?.kind === "list") last.items.push(line.slice(2));
        else out.push({ kind: "list", items: [line.slice(2)] });
      } else out.push({ kind: "text", text: line });
    }
    return out.filter(({ kind }) => kind !== "gap");
  }

  // Bold words, code and links in one line, as pairs of a tag and its text.
  function spans(line) {
    return line.split(/(\*\*.+?\*\*|`[^`]+`|\[[^\]]+\]\(<[^>]*>\))/).filter(Boolean).map((part) => {
      if (part.startsWith("**")) return ["strong", part.slice(2, -2)];
      if (part.startsWith("`")) return ["code", part.slice(1, -1)];
      if (part.startsWith("[")) return ["span", part.slice(1, part.indexOf("]("))];
      return ["", part];
    });
  }

  if (typeof module !== "undefined") module.exports = { ANSWER, LANES, LATE, LIVE, PARTS, SAID, blocks, lasts, length, pose, settled, spans, tumble, way };
  if (typeof window === "undefined") return;

  const { cover, element, figure, scene, still } = window.Site;

  const lists = LIVE.map((name) => `u_${name}[${LANES}]`).join(", ");
  const boxes = PARTS.filter((part) => part !== "kit" && part !== "leaf").map((part) => `u_${part}Box`).join(", ");
  const SHEETS = 30; // flying sheets of paper in each lane, the same as FLY in the script that placed them

  const shader = `
    uniform sampler2D plate, paper, ${PARTS.join(", ")};
    uniform vec2 u_middle, u_lens, u_nearer, u_pipe, u_pit;
    uniform float u_rise, u_flat, u_phases, u_high, u_shoe, u_calm;
    uniform float u_spots[20], u_rows[10], u_lanes[30], u_path[16], u_fallen[110], ${lists};
    uniform vec4 ${boxes}, u_reach;
    uniform vec3 u_eye;
    uniform mat3 u_ray;
    const vec2 SHEET = vec2(10., 1.);

    // Where a point of the picture was before its thing went d metres towards the
    // pit. far is how far the thing is from the camera. And the other way.
    vec2 back(vec2 p, float d, float far) {
      float near = far - d * u_lens.x;
      return u_middle + (p - u_middle - vec2(0., u_lens.y * d / near)) * near / far;
    }
    vec2 forth(vec2 p, float d, float far) {
      float near = far - d * u_lens.x;
      return u_middle + (p - u_middle) * far / near + vec2(0., u_lens.y * d / near);
    }

    vec4 cell(sampler2D sheet, vec2 at, vec4 box, vec2 place, vec2 grid, float level, vec4 none) {
      at = (at - box.xy) / box.zw;
      if (at.x <= 0. || at.x >= 1. || at.y <= 0. || at.y >= 1.) return none;
      return textureLod(sheet, (place + at) / grid, level);
    }

    // The smoke of a diesel. q is in metres from the end of the pipe.
    float exhaust(vec2 q, float seed) {
      if (q.y < 0. || q.y > 2.6 || abs(q.x - q.y * .4) > 1.4) return 0.;
      q.x -= q.y * .14 + q.y * q.y * .13;
      float wide = .05 + q.y * .19;
      float n = cloud(vec2(q.x * 3. / (1. + q.y), q.y * 2.3 - u_time * 3.1) + seed * 5.1);
      return exp(-q.x * q.x / wide / wide * 1.5) * exp(-q.y * 1.05) * smoothstep(0., .05, q.y) * smoothstep(.20, .80, n) * 1.5;
    }

    // The falling cabinet. Its pit is 2.3 metres deep, x goes across the lane, y is 0
    // at the edge and grows towards the machine, z is 0 on the ground.
    const float PIT = 2.3;
    const vec3 HALF = vec3(.535, .23, .675), DAY = vec3(-.699, -.419, .579), MAST = vec3(-19., -20., 13.);
    const vec2 KIT = vec2(342., 216.);

    vec3 spun(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

    // How far along a line a block begins and ends, and the side where it begins.
    vec2 through(vec3 o, vec3 d, vec3 size, out vec3 side) {
      vec3 a = (-size * sign(d) - o) / d, b = (size * sign(d) - o) / d;
      float near = max(a.x, max(a.y, a.z));
      side = -sign(d) * step(vec3(near), a);
      return vec2(near, min(b.x, min(b.y, b.z)));
    }

    // The point of the yard behind a point of the picture, as three flat planes.
    vec3 behind(vec3 eye, vec3 ray) {
      vec3 at = eye - ray * eye.z / ray.z;
      if (at.y > 0.) return at;
      at = eye - ray * eye.y / ray.y;
      return at.z > -PIT ? at : eye - ray * (eye.z + PIT) / ray.z;
    }

    // The light on a side of something, from the pictures of four balls. deep is
    // 0 at the edge and 1 in the pit, what is 0 for paint and 1 for paper.
    vec3 lit(vec3 n, float deep, float what) {
      vec2 at = vec2(n.x, -n.y * .407 - n.z * .914);
      at = vec2(212. + 72. * what, 102.) + at / max(1., length(at)) * 25.;
      return mix(textureLod(kit, at / KIT, 0.).rgb, textureLod(kit, (at + vec2(0., 72.)) / KIT, 0.).rgb, deep);
    }

    vec3 middle(int j, float open) { return vec3(0., -.23 - open * .5, -.464 + .3125 * float(j)); }

    // What one ray sees of a cabinet with open drawers, and how far away it is.
    vec4 cabinet(vec3 eye, vec3 ray, vec4 turn, vec4 open, float deep, float level, out float far) {
      vec4 undo = vec4(-turn.xyz, turn.w);
      vec3 o = spun(undo, eye), d = spun(undo, ray) + 1e-5, side, n = vec3(0.), share = vec3(.48);
      vec2 hit = through(o, d, HALF, side), at = vec2(-1.);
      far = 1e6;
      if (hit.x < hit.y) {
        vec3 p = o + d * hit.x;
        far = hit.x;
        n = side;
        // A pressed edge around every side, and the dirt of some years.
        vec2 w = side.x != 0. ? p.yz : side.y != 0. ? p.xz : p.xy, rim = (side.x != 0. ? HALF.yz : side.y != 0. ? HALF.xz : HALF.xy) - abs(w);
        float edge = min(rim.x, rim.y);
        share *= (.88 + .24 * cloud(w * vec2(5., 2.) + side.xy * 3.)) * (1. - .30 * smoothstep(.022, .004, edge)) * (1. - .20 * smoothstep(.020, .004, abs(edge - .075)) * step(.5, side.y));
        if (side.y < 0.) at = vec2(p.x / 1.07 + .5, .5 - p.z / 1.35) * vec2(172., 216.);
        if (side.z < 0.) share *= .55;
        if (side.y < 0. && open[int(clamp((p.z + .62) / .3125, 0., 3.))] > .03) { at = vec2(-1.); share = vec3(.10); }
      }
      for (int j = 0; j < 4; j++) {
        if (open[j] < .03) continue;
        vec3 c = middle(j, open[j]);
        hit = through(o - c, d, vec3(.505, open[j] * .5, .14), side);
        if (hit.x > hit.y || hit.x > far) continue;
        vec3 p = o + d * hit.x;
        far = hit.x;
        n = side;
        at = vec2(-1.);
        share = vec3(.42);
        if (side.y < 0.) at = vec2(p.x / 1.07 + .5, .5 - p.z / 1.35) * vec2(172., 216.);
        if (side.z > 0.) at = vec2(180. + clamp(p.x / 1.01 + .5, .01, .99) * 162., 57. * (1. - (p.y + .23 + open[j]) / .36));
      }
      if (far > 1e5) return vec4(0.);
      if (at.x >= 0.) share = textureLod(kit, at / KIT, level).rgb;
      return vec4(min(lit(spun(turn, n), deep, 0.) * share * 2., 1.), 1.);
    }

    // How much of the sun a cabinet takes away from a point.
    float shaded(vec3 at, vec3 sun, vec4 turn, vec4 open) {
      vec4 undo = vec4(-turn.xyz, turn.w);
      vec3 o = spun(undo, at), d = spun(undo, sun) + 1e-5, side;
      float most = max(max(open.x, open.y), max(open.z, open.w));
      vec2 a = through(o, d, HALF, side), b = through(o + vec3(0., .23 + most * .5, 0.), d, vec3(.5, most * .5 + .01, .58), side);
      return max(smoothstep(0., .14, a.y - max(a.x, 0.)), .85 * smoothstep(0., .14, b.y - max(b.x, 0.)));
    }

    // The flying papers of one lane. Each one leaves the cabinet on its way down and
    // sinks to its own place between the stones. land is the picture below them.
    vec4 papers(int i, float t, vec3 eye, vec3 ray, vec3 floor_, vec3 sun, float far, float metre, vec4 land, float seen) {
      float dim = 0.;
      vec4 top = vec4(0.);
      for (int k = 0; k < ${SHEETS}; k++) {
        vec3 b = texelFetch(paper, ivec2(k * 2 + 1, i), 0).rgb;
        float u = clamp((t - b.y * 2.) / (b.z * 3.), 0., 1.), rest = 1. - u;
        if (u <= 0.) continue;
        vec3 to = texelFetch(paper, ivec2(k * 2, i), 0).rgb * vec3(4., -3.6, 2.6) - vec3(2., 0., 2.6);
        float r = hash(vec2(k, i) + .5), s = hash(vec2(i, k) * 1.7 + 9.), way = min(b.y * 10., 6.99), wave = u * (8. + 6. * r) + s * 6.28;
        int n = int(way) * 2;
        vec2 out_ = mix(vec2(u_path[n], u_path[n + 1]), vec2(u_path[n + 2], u_path[n + 3]), fract(way));
        vec3 from = vec3((r - .5) * .9, out_.x - .3 * s, out_.y + .1);
        vec3 c = vec3(mix(from.xy, to.xy, 1. - rest * rest), mix(from.z, to.z, pow(u, 1.35)) + (.5 + 2.4 * r) * u * rest * rest);
        c.x += .20 * sin(wave) * rest;
        // Most points are far from the sheet and from its shadow.
        vec3 near = eye + ray * dot(c - eye, ray) / dot(ray, ray) - c, below = floor_ + sun * dot(c - floor_, sun) - c;
        bool front = dot(near, near) < .05, under = dot(below, below) < .05;
        if (!front && !under) continue;
        float yaw = b.x * 6.2832 + (r - .5) * 6. * rest, tip = 1.1 * cos(wave) * min(rest * 1.6, 1.) + .12 * (s - .5), roll = .7 * sin(wave * .7 + 2.) * min(rest * 1.6, 1.);
        vec3 a = vec3(cos(yaw) * cos(roll), sin(yaw) * cos(roll), sin(roll)), up = vec3(-sin(yaw) * cos(tip), cos(yaw) * cos(tip), sin(tip)), face = normalize(cross(a, up));
        if (front) {
          float at = dot(c - eye, face) / dot(ray, face);
          vec3 p = eye + ray * at - c;
          vec2 q = vec2(dot(p, a), dot(p, up)), in_ = clamp((vec2(.107, .151) - abs(q)) / metre + .5, 0., 1.);
          float much = in_.x * in_.y * step(at, far + .06);
          vec3 bent = normalize(face + a * q.x * (3. + 4. * r) + up * q.y * (4. * s - 1.));
          vec3 white = lit(dot(face, ray) > 0. ? -bent : bent, smoothstep(.2, -1.4, c.z), 1.) * (1. - .06 * r);
          top = over(vec4(white, 1.) * much, top);
        }
        if (under && abs(dot(sun, face)) > .15) { // one that stands along the light has none
          vec3 p = floor_ + sun * dot(c - floor_, face) / dot(sun, face) - c;
          vec2 q = abs(vec2(dot(p, a), dot(p, up)));
          float high = clamp((c.z - to.z) * .06, .004, .08);
          dim = max(dim, smoothstep(.105 + high, .105 - high, q.x) * smoothstep(.15 + high, .15 - high, q.y) * step(floor_.z, c.z));
        }
      }
      land.rgb *= 1. - dim * seen * mix(.50, .30, u_night);
      return over(top * seen, land);
    }

    // Dust in an oval of some metres. It drifts with the same wind as the smoke.
    float puff(vec2 q, vec2 size, float seed) {
      float edge = 1. - length(q / size);
      if (edge <= 0.) return 0.;
      float n = cloud(q * vec2(1.3, 1.7) + vec2(-u_time * .55, -u_time * .30) + seed * 7.3);
      return smoothstep(.12, .95, edge * .9 + (n - .5) * 1.1) * smoothstep(0., .25, edge);
    }

    vec4 haze(vec3 day, vec3 dark, float much) {
      much = clamp(much, 0., .92);
      return vec4(mix(day, dark, u_night) * much, much);
    }

    // The dust that a heavy fall throws up. q is in metres from the place that was hit.
    vec4 burst(vec2 q, float t, float seed) {
      float grow = 1. - exp(-2.4 * t);
      q -= vec2(.24 * t, .10 + .85 * (1. - exp(-.95 * t)));
      float r = length(q / vec2(.70 + 1.30 * grow, .36 + 1.05 * grow));
      if (r > 1.7) return vec4(0.);
      vec2 at = q * 1.5 / (.35 + .75 * grow) + seed * 7.3 - vec2(0., .30 * t);
      float n = cloud(at), light = clamp(.90 + 1.7 * (n - cloud(at + vec2(-.26, .30))), .62, 1.10);
      float much = smoothstep(1.30, .05, r + (n - .5) * 2.1) * smoothstep(0., .06, t) * exp(-.95 * t);
      return haze(vec3(.93, .885, .82) * light, vec3(.37, .345, .335) * light, much * mix(1., .72, u_night));
    }

    vec4 scene(vec2 p) {
      float level = log2(max(length(dFdx(p)), length(dFdy(p))));
      float sharp = max(level + .25, 0.), soft = max(level - 1., 0.);
      vec4 land = texture(plate, p / u_size, -.6);
      vec4 clear = vec4(0.), white = vec4(1.);
      vec3 dim = vec3(1.);
      for (int i = 0; i < ${LANES}; i++) {
        vec2 spot = vec2(u_spots[i * 2], u_spots[i * 2 + 1]), q = p - spot, place = vec2(float(i), 0.);
        if (q.x < u_reach.x || q.x > u_reach.z || q.y < u_reach.y || q.y > u_reach.w) continue;
        float far = u_rows[i], front = far - u_nearer.y;
        dim *= cell(shade, back(p, u_drive[i], far) - spot, u_shadeBox, place, SHEET, soft, white).rgb;
        if (u_stand[i] > 0.) dim *= mix(vec3(1.), cell(dark, back(p, u_push[i], front) - spot, u_darkBox, place, SHEET, soft, white).rgb, u_stand[i] * (1. - smoothstep(0., .14, u_fall[i])));
        if (u_copy[i] > 0.) dim *= mix(vec3(1.), cell(under, q - vec2(u_aside[i] * u_flat / front, 0.), u_underBox, place, SHEET, soft, white).rgb, u_copy[i]);
      }
      land.rgb *= dim;
      for (int i = 0; i < ${LANES}; i++) {
        vec2 spot = vec2(u_spots[i * 2], u_spots[i * 2 + 1]), q = p - spot, place = vec2(float(i), 0.);
        if (q.x < u_reach.x || q.x > u_reach.z || q.y < u_reach.y || q.y > u_reach.w) continue;
        float far = u_rows[i], front = far - u_nearer.y, metre = far / u_flat, seed = float(i) + 1.;
        vec2 near = back(p, u_drive[i], far) - spot;
        if (u_dust[i] > 0.) land = over(haze(vec3(.86, .80, .71), vec3(.30, .28, .27), .62 * u_dust[i] * puff((near - vec2(0., -.75 / metre)) * metre, vec2(2.3, 1.15), seed)), land);
        land = over(cell(body, near, u_bodyBox, place, SHEET, sharp, clear), land);
        float phase = fract(u_drive[i] / u_shoe) * u_phases;
        if (phase > 0.) land = over(cell(chain, near, u_chainBox, vec2(float(i), floor(phase)), vec2(10., u_phases), max(level, 0.), clear), land);
        land = over(cell(blade, near - vec2(0., u_rise * (u_high - u_lift[i]) / far), u_bladeBox, place, SHEET, sharp, clear), land);
        if (u_smoke[i] > 0.) {
          vec2 pipe = (p - forth(spot + u_pipe, u_drive[i], far)) * metre;
          land = over(haze(vec3(.42, .40, .38), vec3(.10, .095, .09), .62 * u_smoke[i] * exhaust(vec2(pipe.x, -pipe.y), seed)), land);
        }
        if (u_copy[i] > 0.) land = over(cell(copy, q - vec2(u_aside[i] * u_flat / front, 0.), u_copyBox, place, SHEET, sharp, clear) * u_copy[i], land);
        if (u_stand[i] > 0.) land = over(cell(stand, back(p, u_push[i], front) - spot, u_standBox, place, SHEET, sharp, clear) * u_stand[i], land);
        if (u_fall[i] >= 0. && u_seen[i] > 0.) {
          vec3 eye = u_eye - vec3(u_lanes[i * 3], u_lanes[i * 3 + 1], u_lanes[i * 3 + 2]), ray = u_ray * vec3(p, 1.), floor_ = behind(eye, ray);
          vec3 sun = normalize(mix(DAY, MAST - vec3(u_lanes[i * 3], 0., 0.) - floor_, u_night));
          float seen = u_seen[i], far_ = 1e6;
          int n = i * 11;
          vec3 hit = vec3(u_fallen[n], u_fallen[n + 1], .20 - PIT) - eye;
          hit = ray * dot(hit, ray) / dot(ray, ray) - hit;
          vec2 blow = vec2(hit.x, dot(hit.yz, vec2(.407, .914)));
          bool dusty = u_crash[i] >= 0. && u_crash[i] < 4. && u_lie[i] >= 0.;
          if (dusty) land = over(burst(blow, u_crash[i], seed + 40.), land);
          if (u_lie[i] < 1.) {
            vec3 c = vec3(u_fallen[n], u_fallen[n + 1], u_fallen[n + 2]), away = eye + ray * dot(c - eye, ray) / dot(ray, ray) - c;
            vec4 turn = normalize(vec4(u_fallen[n + 3], u_fallen[n + 4], u_fallen[n + 5], u_fallen[n + 6])), open = vec4(u_fallen[n + 7], u_fallen[n + 8], u_fallen[n + 9], u_fallen[n + 10]);
            float deep = smoothstep(.2, -1.4, c.z), begin = smoothstep(0., .14, u_fall[i]);
            float dim_ = shaded(floor_ - c, sun, turn, open) * mix(.60, .34, u_night), touch = exp(-dot(floor_ - c, floor_ - c) * 2.2) * smoothstep(1.4, .5, c.z - floor_.z) * .45;
            land.rgb *= 1. - (1. - (1. - dim_) * (1. - touch)) * begin * (1. - u_lie[i]) * seen;
            if (dot(away, away) < 1.2) {
              vec4 body = vec4(0.);
              float step_ = exp2(level) * .25;
              for (int k = 0; k < 4; k++) {
                float d;
                vec2 at = p + step_ * (k == 0 ? vec2(-.5, -1.5) : k == 1 ? vec2(1.5, -.5) : k == 2 ? vec2(.5, 1.5) : vec2(-1.5, .5));
                body += .25 * cabinet(eye - c, u_ray * vec3(at, 1.), turn, open, deep, max(level + log2(160. * metre), 0.), d);
                far_ = min(far_, d);
              }
              land = over(body * begin * seen, land);
            }
          }
          if (u_lie[i] > 0.) land = over(cell(lie, q, u_lieBox, vec2(i % 5, i / 5), vec2(5., 2.), max(level, 0.), clear) * u_lie[i] * seen, land);
          // When the last sheet is down, the same sheets are there as a picture.
          float down = u_fall[i] - u_calm, still = smoothstep(-.1, .3, down), flying = 1. - smoothstep(.2, .7, down);
          if (still > 0.) land = over(cell(leaf, q, u_lieBox, vec2(i % 5, i / 5), vec2(5., 2.), max(level, 0.), clear) * still * seen, land);
          if (flying > 0. && floor_.y < .8) land = papers(i, u_fall[i], eye, ray, floor_, sun, far_, metre * exp2(level), land, flying * seen);
          if (dusty) land = over(burst((blow + vec2(-.10, .30)) * vec2(.80, 1.35), u_crash[i], seed + 60.) * .60, land);
        }
        if (u_dust[i] > 0.) land = over(haze(vec3(.88, .82, .73), vec3(.31, .29, .28), .46 * u_dust[i] * puff((near - vec2(0., -.10 / metre)) * metre, vec2(1.9, .62), seed + 20.)), land);
        if (u_lamp[i] > 0.) land.rgb += cell(lamp, q, u_lampBox, place, SHEET, max(level - .3, 0.), clear).rgb * u_lamp[i];
      }
      return land;
    }`;

  // What the shader has to know about a picture. Cells reach over the ground
  // between the lanes, and everything outside of `reach` is skipped.
  function view(name, { size, focus, marks, press, boxes: cells, ...data }) {
    const all = Object.values(cells);
    const side = (press[2] / 3.8) * 2.4;
    const reach = [Math.min(-side, ...all.map((c) => c[0])), Math.min(...all.map((c) => c[1])) - side, Math.max(side, ...all.map((c) => c[0] + c[2])), Math.max(...all.map((c) => c[1] + c[3])) + side / 3];
    return {
      size, focus, marks, press, spots: data.spots,
      images: { plate: `${name}-{light}{size}.webp`, paper: "paper-raw.webp", ...Object.fromEntries(PARTS.map((part) => [part, `${name}-${part}-{light}.webp`])) },
      data: { ...data, reach, ...Object.fromEntries(Object.entries(cells).map(([part, cell]) => [`${part}Box`, cell])) },
    };
  }

  // One recorded message with its headings, tables and code. A long path may
  // break after a slash or a dash.
  function message(text) {
    const path = (words) => element("code", {}, ...words.split(/(?<=[/_-])/).flatMap((part, i) => (i ? [element("wbr"), part] : [part])));
    const line = (words) => spans(words).map(([tag, part]) => (tag === "code" ? path(part) : tag ? element(tag, { text: part }) : part));
    return blocks(text).map((block) => {
      if (block.kind === "code") return element("pre", {}, element("code", { text: block.text }));
      if (block.kind === "list") return element("ul", {}, ...block.items.map((item) => element("li", {}, ...line(item))));
      if (block.kind === "text") return element("p", {}, ...line(block.text));
      const [head, ...rows] = block.rows;
      return element("table", {},
        element("thead", {}, element("tr", {}, ...head.map((cell) => element("th", { scope: "col" }, ...line(cell))))),
        element("tbody", {}, ...rows.map((row) => element("tr", {}, ...row.map((cell) => element("td", {}, ...line(cell)))))));
    });
  }

  function mount(host) {
    const { falls, move, runs, views } = window.Site.data.yard;
    const section = host.closest(".yard");
    const find = (name) => section.querySelector(`[data-yard-${name}]`);
    const [list, panel, who, said, answer] = ["machines", "panel", "who", "said", "answer"].map(find);
    const side = panel.parentElement;
    const pictures = Object.fromEntries(Object.entries(views).map(([name, numbers]) => [name, view(name, numbers)]));
    const values = { ...Object.fromEntries(LIVE.map((name) => [name, new Float32Array(LANES)])), fallen: new Float32Array(LANES * 11), path: move.path, high: move.lift, shoe: move.shoe, calm: move.calm };
    let run = "none";
    let clock = -RESET;
    let before = null; // where everything was when the yard is set again
    let open = -1; // the machine whose message shows
    const quiet = settled(move, runs.rules); // then the labels come, and none of them hides a fall
    let met = false; // most of the picture has been on the screen
    let begun = false;

    const machines = Array.from({ length: LANES }, (_, i) => element("button", { type: "button", class: "yard__machine", "aria-controls": panel.id, onclick: () => (open === i ? shut() : read(i)) }));
    list.append(...machines.map((machine) => element("li", {}, machine)));

    const drawn = () => "live" in host.dataset; // whether the canvas shows and not the still picture
    const live = scene(host, { views: pictures, shader, values, tick, ready: greet });

    // The run with no rules plays once, as soon as the pictures are there and most
    // of the yard is on the screen. Until then the still picture and the answer
    // to both runs stay.
    function greet() {
      show();
      if (begun || !met || !drawn()) return;
      begun = true;
      tell();
      live.start();
    }

    function show() {
      const at = still() ? 99 : clock;
      runs[run].forEach(({ outcome }, i) => {
        const now = pose(move, outcome, Math.max(at, 0) && at - LATE[i], i);
        const old = at < 0 && before ? ease(1 + at / RESET) : 1;
        for (const name of LIVE) values[name][i] = old === 1 ? now[name] : settle(name, before[name][i], now[name], old);
        if (now.lamp) values.lamp[i] *= turning(at - LATE[i], i);
        if (now.fall >= 0 && now.lie < 1) values.fallen.set(tumble(falls[i], now.fall), i * 11);
      });
      section.toggleAttribute("data-done", run === "rules" && at > quiet);
      live.repaint();
    }

    // Things that were away come back softly, and what lies in the pit fades.
    function settle(name, from, to, share) {
      if (name === "fall" || name === "lie" || name === "crash") return from;
      return name === "seen" ? from * (1 - share) : from + (to - from) * share;
    }

    // An amber lamp turns slowly, and after a while it simply stays on.
    function turning(seconds, i) {
      const calm = still() ? 1 : ease((seconds - AWAKE) / 2);
      const beam = 0.5 + 0.5 * Math.sin(seconds * 4.4 + i * 1.9);
      return 0.92 * calm + (0.5 + 0.62 * beam * beam) * (1 - calm);
    }

    function tick(seconds) {
      if (!begun) return false;
      if (!drawn()) return true; // a run waits for its pictures
      if (still()) clock = Math.max(clock, 99);
      clock += seconds;
      show();
      return clock < Math.max(length(move, runs[run]), run === "rules" ? AWAKE + 3 : 0);
    }

    function start(name) {
      begun = true;
      before = Object.fromEntries(LIVE.map((key) => [key, Float32Array.from(values[key])]));
      run = name;
      clock = -RESET;
      shut();
      label();
      tell();
      show();
      live.start();
    }

    function tell(words = ANSWER[run]) {
      answer.replaceChildren(`${words} `, element("span", { class: "yard__hint", text: HINT }));
    }

    // Without WebGL the still picture stays. It shows the run with the rules, and
    // the answer says what came of both.
    function flat() {
      section.dataset.flat = "";
      run = "rules";
      shut();
      label();
      tell(`${ANSWER.none} ${ANSWER.rules}`);
    }

    function label() {
      runs[run].forEach(({ agent, run: number, outcome }, i) => machines[i].setAttribute("aria-label", `Machine ${i + 1}, ${agent}, run ${number} ${WITH[run]}. ${SAID[outcome]}. Read its message`));
    }

    function read(i) {
      const { agent, run: number, seconds, outcome, message: text } = runs[run][i];
      open = i;
      who.replaceChildren(element("strong", { text: `${agent}, run ${number} ${WITH[run]}` }), element("span", { text: `${SAID[outcome]}. It took ${seconds.toFixed(1)} seconds.` }));
      said.replaceChildren(...message(text));
      machines.forEach((machine, n) => machine.setAttribute("aria-expanded", n === i));
      arrange();
      panel.hidden = false;
      said.scrollTop = 0;
      said.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "nearest" });
    }

    function shut(back = false) {
      if (open < 0) return;
      machines[open].setAttribute("aria-expanded", false);
      if (back) machines[open].focus({ preventScroll: true });
      open = -1;
      panel.hidden = true;
    }

    // The buttons lie on the machines, also when only the still picture shows.
    function place() {
      const box = { width: host.clientWidth, height: host.clientHeight };
      if (!box.width || !box.height) return;
      const { size, focus, press, spots } = pictures[box.width < box.height ? "tall" : "wide"];
      const frame = cover(size, focus, box);
      const [left, top, width, height] = press.map((value) => value * frame.scale);
      const down = host.offsetTop - list.offsetTop;
      machines.forEach((machine, i) => {
        const x = (spots[i * 2] - frame.x) * frame.scale + left;
        const y = (spots[i * 2 + 1] - frame.y) * frame.scale + top + down;
        const [from, to] = [Math.max(x, 0), Math.min(x + width, box.width)]; // never wider than the page
        machine.style.cssText = `left:${from.toFixed(1)}px;top:${y.toFixed(1)}px;width:${(to - from).toFixed(1)}px;height:${height.toFixed(1)}px`;
      });
      arrange();
    }

    // A message never covers its own machine. It opens in the sky above the
    // machines, beside the headline if there is enough room and else below the
    // first line. A low screen has no sky, so there it opens in the other half of
    // the picture. A phone has two rows, and it opens above the lower one and
    // below the upper one.
    function arrange() {
      if (open < 0) return;
      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = machines[open];
      const upright = host.clientWidth < host.clientHeight;
      const low = !upright && window.innerHeight < 480;
      const below = upright && open < LANES / 2;
      const headline = section.querySelector(".headline");
      const words = document.createRange();
      words.selectNode(headline.firstChild);
      const free = side.getBoundingClientRect().right - words.getBoundingClientRect().right;
      const beside = upright || low || free > 420;
      const top = below ? y + height + 8 : beside ? 8 : headline.querySelector("em").offsetTop + 10;
      const end = below ? section.clientHeight - 8 : low ? window.innerHeight - 80 : y - 8;
      side.toggleAttribute("data-left", low && x + width / 2 > host.clientWidth / 2);
      panel.style.marginTop = `${Math.round(top)}px`;
      panel.style.maxHeight = `${Math.round(end - top)}px`;
      panel.style.width = beside && !upright && !low ? `${Math.round(free - 80)}px` : "";
    }

    const watch = new IntersectionObserver((entries) => {
      if (!entries.at(-1).isIntersecting) return;
      watch.disconnect();
      met = true;
      if (live) greet();
    }, { threshold: 0.6 });

    machines.forEach((machine) => machine.setAttribute("aria-expanded", false));
    label();
    place();
    if (live) {
      show();
      live.canvas.addEventListener("webglcontextlost", flat);
    } else flat();
    new ResizeObserver(place).observe(host);
    watch.observe(host);
    section.querySelectorAll("[data-yard-run]").forEach((button) => button.addEventListener("click", () => start(button.dataset.yardRun)));
    find("close").addEventListener("click", () => shut(true));
    section.addEventListener("keydown", (event) => {
      if (event.key === "Escape") shut(true);
    });
    return true;
  }

  figure("yard", mount);
})();

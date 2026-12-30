// The Contact page. A railway bridge misses three pieces and a train waits.
// Every filled field of the form lifts one piece from a barge into the gap, and
// the button opens the mail app while the train crosses. The email never waits
// for the picture.
(function () {
  "use strict";

  const ADDRESS = "ashishkaloge.dev@gmail.com";
  const FIELDS = ["name", "topic", "message"];
  const PAINTED = { name: "Name", topic: "Topic", message: "Message" };
  const SHORT = { "An open source tool": "Open source", "Working together": "Work with me" };

  /* The email */

  function filled(value) {
    return value.trim() !== "";
  }

  function subjectOf(name, topic) {
    return [topic || (name && "Hello"), name && `from ${name}`].filter(Boolean).join(", ");
  }

  // Half an emoji cannot be encoded, so it becomes the usual sign for a broken
  // letter. Mail apps want line ends of two characters.
  function mailLink({ name = "", topic = "", message = "" }) {
    const encode = (text) => encodeURIComponent(text.replace(/\p{Surrogate}/gu, "\uFFFD"));
    const subject = subjectOf(name.trim().replace(/\s+/g, " "), topic.trim());
    const body = message.trim().replace(/\r\n?|\n/g, "\r\n");
    const parts = [subject && `subject=${encode(subject)}`, body && `body=${encode(body)}`].filter(Boolean);
    return `mailto:${ADDRESS}${parts.length ? `?${parts.join("&")}` : ""}`;
  }

  // Chrome on Windows does nothing at all with a mail link that is longer than
  // this. Then the message goes by copy and paste, so that no word gets lost.
  const LONGEST = 2000;

  function mailFor(values, windows) {
    const link = mailLink(values);
    if (!windows || link.length <= LONGEST) return { link, copied: false };
    return { link: mailLink({ ...values, message: "" }), copied: true };
  }

  function askFor(missing) {
    const names = new Intl.ListFormat("en-GB").format(missing.map((key) => `your ${key}`));
    const [are, them] = missing.length > 1 ? ["are", "them"] : ["is", "it"];
    return `${names[0].toUpperCase()}${names.slice(1)} ${are} still missing. Please add ${them}, or press the button again to write without ${them}.`;
  }

  /* The three pieces */

  // The fields in the order in which they were filled. Every one of them is a
  // piece in the bridge, and the others still lie on the barge.
  function orderOf(before, values) {
    const kept = before.filter((key) => filled(values[key]));
    return [...kept, ...FIELDS.filter((key) => filled(values[key]) && !kept.includes(key))];
  }

  function paintOf(key, value) {
    const text = value.trim().replace(/\s+/g, " ");
    if (!text || key === "message") return PAINTED[key];
    return SHORT[text] || text;
  }

  // What is painted on the left, the right and the middle piece. The pieces go
  // up in this order, so a word moves to a piece and never a piece to a word.
  function paints(order, values) {
    const rest = FIELDS.filter((key) => !order.includes(key));
    return [...order.map((key) => ({ key, text: paintOf(key, values[key]) })), ...rest.map((key) => ({ key, text: PAINTED[key] }))];
  }

  function letters(text) {
    return Intl.Segmenter ? [...new Intl.Segmenter().segment(text)].map(({ segment }) => segment) : [...text];
  }

  // A long text is painted smaller, down to a limit. After that it ends with the
  // last whole word that has room, and only one long word is cut inside. room and
  // wide are measured in the same unit, for letters of the full size.
  function fit(text, room, wide, least = 0.68) {
    const fits = (part) => wide(part) * least <= room;
    const words = text.split(" ");
    while (words.length > 1 && !fits(words.join(" "))) words.pop();
    let part = words.join(" ");
    if (part !== text) part = part.replace(/(?<=.)[\s\p{P}&+]+$/u, "");
    if (!fits(part)) {
      const kept = letters(part);
      while (kept.length > 1 && !fits(`${kept.join("")}…`)) kept.pop();
      part = `${kept.join("")}…`;
    }
    return { text: part, size: Math.min(1, room / (wide(part) || 1)) };
  }

  // The sheet of the painted words has one row for each piece. The letters stay on
  // the flat side of the piece, and the empty strip around them keeps two rows apart
  // when the sheet is read at a small size. Lengths in metres, fine is pixels a metre.
  const ROW = { long: 11, tall: 3.5, side: 2.5, fine: 64 };

  // The capitals stand in the middle of the side. A word that reaches too far up or
  // down, such as Ễ or a g on a small screen, moves as far as it has to, and it gets
  // smaller when it is taller than the side. under is the line of the letters, from
  // the middle down. All in one unit.
  function stand({ up, down, capital }, side) {
    const less = Math.min(1, side / (up + down || 1));
    const line = (capital / 2) * less;
    const low = Math.max(0, line + down * less - side / 2);
    const high = Math.max(0, up * less - line - side / 2);
    return { less, under: line - low + high };
  }

  /* The building site. One number tells how far the work is, from 0 to 3, and
     everything else follows from it. So it can stop, turn back and go on at any
     moment. All lengths are metres. */

  const HOISTED = 0.58; // the share of one step until the piece is in the bridge
  const HIGH = 5.2; // where empty hooks wait above the deck
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const between = (x, from, to) => clamp((x - from) / (to - from));
  const soft = (x) => x * x * (3 - 2 * x);
  const mix = (a, b, t) => a + (b - a) * t;

  // A crane starts softly, runs steadily and slows down long before it arrives.
  function hoist(t) {
    const [gas, brake] = [0.16, 0.55];
    const whole = gas / 2 + (brake - gas) + (1 - brake) / 2;
    if (t < gas) return (t * t) / (2 * gas) / whole;
    if (t < brake) return (gas / 2 + t - gas) / whole;
    return 1 - ((1 - t) * (1 - t)) / (2 * (1 - brake)) / whole;
  }

  // Each piece that leaves the barge lets it come up. Without the left one it
  // leans to the right, until the right one is gone too.
  function afloat(work, facts) {
    const gone = [0, 1, 2].map((i) => soft(between(work - i, 0, 0.05)));
    return { deck: facts.float * (gone[0] + gone[1] + gone[2]), tilt: facts.lean * (gone[0] - gone[1]) };
  }

  function piecesAt(steps, facts, { deck, tilt }) {
    return facts.seat.map((seat, i) => {
      const t = between(steps[i], 0, HOISTED);
      const lying = facts.low + deck - Math.sin(tilt) * facts.rest[i];
      const z = Math.max(lying, mix(facts.low, facts.deck, hoist(t)));
      return { x: mix(facts.rest[i], seat, soft(between(t, 0.5, 1))), z, tilt: tilt * (1 - clamp((z - lying) / 0.6)), up: clamp((z - facts.low) / (facts.deck - facts.low)) };
    });
  }

  // A frame rolls out over its first piece to reach the middle, and it goes home
  // when the last piece is in the bridge.
  function rollsAt(steps, facts) {
    const home = soft(between(steps[2], HOISTED + 0.1, 0.97));
    return [0, 1].map((i) => soft(between(steps[i], HOISTED + 0.08, 0.92)) * (1 - home) * facts.roll);
  }

  // Both hooks of a frame hold the piece at its own side. Then the frame moves
  // on, and its front hook goes down to the middle piece.
  function hooksOf(i, steps, roll, pieces, facts) {
    const way = i ? 1 : -1;
    const [own, last] = [pieces[i], pieces[2]];
    const parked = facts.deck + HIGH;
    const gone = soft(between(steps[i], HOISTED + 0.02, 0.76));
    return facts.rows.map((row, k) => {
      const top = way * (facts.tip - roll - row);
      if (gone < 1) return { top, x: mix(own.x + top - facts.seat[i], top, gone), z: mix(own.z, parked, gone) };
      const down = k ? soft(between(steps[i], 0.78, 1)) * (1 - soft(between(steps[2], HOISTED + 0.02, 0.8))) : 0;
      return { top, x: mix(top, last.x + way * (facts.tip - facts.roll - row), down), z: mix(parked, last.z, down) };
    });
  }

  function site(work, facts, boat = afloat(work, facts)) {
    const steps = [0, 1, 2].map((i) => clamp(work - i));
    const pieces = piecesAt(steps, facts, boat);
    const rolls = rollsAt(steps, facts);
    return {
      pieces,
      rolls,
      hooks: [0, 1].flatMap((i) => hooksOf(i, steps, rolls[i], pieces, facts)),
      seams: [0, 1].map((i) => between(steps[i], HOISTED - 0.04, HOISTED)),
      joined: between(steps[2], HOISTED, HOISTED + 0.06),
      wire: soft(between(steps[2], HOISTED + 0.1, 0.97)),
      closed: work === 3,
    };
  }

  if (typeof module !== "undefined") module.exports = { ADDRESS, FIELDS, HOISTED, LONGEST, afloat, askFor, filled, fit, hoist, mailFor, mailLink, orderOf, paints, ROW, site, stand };
  if (typeof document === "undefined") return;

  const { figure, onTheme, scene, still } = window.Site;
  const LEAN = 0.017; // how far the barge leans, in radians
  const HELD = 2.15; // the middle of the words under the deck, in metres
  const FADE = 350; // milliseconds in which the words change places

  /* The picture */

  function shaderFor({ parts, wet, deck, half, web, hung, low, rest, seat, tip }, { ppm, scale, toX, toY }) {
    const float = (x) => (Number.isInteger(Number(x)) ? `${Number(x)}.` : `${x}`);
    const spot = (x, z) => `vec2(${toX(x, -half).toFixed(2)}, ${toY(z, -half).toFixed(2)})`;
    const places = (name) => `vec4(${parts[name].slice(0, 4)}), vec2(${parts[name].slice(4)})`;
    const cut = (name, at = "q") => `part(${at}, ${places(name)})`;
    const size = (name) => `vec2(${parts[name].slice(2, 4)})`;
    const middle = (name) => `vec2(${parts[name][4] + parts[name][2] / 2}, ${parts[name][5] + parts[name][3] / 2})`;
    const three = ["u_one", "u_two", "u_three"];
    return `
      uniform sampler2D plate, map, parts, words;
      uniform vec2 u_from, u_whole, u_sheet, u_rolls, u_barge, u_seams;
      uniform vec4 u_one, u_two, u_three;
      uniform float u_hooks[12];
      uniform float u_water, u_train, u_joined, u_wire, u_green;
      float lod, pixel;
      vec4 part(vec2 q, vec4 cut, vec2 at) {
        vec2 a = q - at;
        if (a.x < 0. || a.y < 0. || a.x > cut.z || a.y > cut.w) return vec4(0);
        return textureLod(parts, (cut.xy + a) / u_sheet, lod);
      }
      vec2 turn(vec2 q, vec2 pivot, float a) {
        vec2 d = q - pivot;
        return pivot + vec2(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a));
      }
      vec4 solid(vec4 c) { return c * smoothstep(.9, 1., c.a); }
      float line(vec2 q, vec2 a, vec2 b, float wide) {
        vec2 d = b - a;
        float away = length(q - a - d * clamp(dot(q - a, d) / dot(d, d), 0., 1.)), w = max(wide, pixel);
        return clamp((w * .5 - away) / pixel + .5, 0., 1.) * wide / w;
      }
      // how is the way from the barge, the lean, and 1 when the piece is in the
      // bridge. There it is lit from another side than on the water. from and to are
      // the same point of the piece in both places.
      vec4 piece(vec2 q, vec4 how, vec2 from, vec2 to, vec4 low, vec2 low_at, vec4 high, vec2 high_at) {
        vec2 at = from + how.xy, r = turn(q, at, how.z) - at;
        return mix(part(r + from, low, low_at), part(r + to, high, high_at), how.w);
      }
      // How much paint is on this point of a piece, from the middle of its deck.
      float paint(vec2 q, vec4 how, vec2 from, float row) {
        vec2 at = from + how.xy, r = (turn(q, at, how.z) - at - vec2(0, ${float((toY(-HELD, -web) - toY(0, -half)).toFixed(2))})) / ${scale(-web).toFixed(4)} / vec2(${float(ROW.long)}, ${float(ROW.tall)}) + .5;
        if (r.x < 0. || r.y < 0. || r.x > 1. || r.y > 1.) return 0.;
        return textureLod(words, vec2(r.x, (row + r.y) / 3.), max(0., log2(pixel * ${(ROW.fine / scale(-web)).toFixed(4)}) - .3)).a;
      }
      // The water with the mirror image of the barge at its present height. The
      // patch goes over into the plate without an edge.
      vec4 river(vec2 p, vec2 q) {
        vec4 none = texture(plate, p / u_size, -.5);
        vec2 rim = smoothstep(vec2(2), vec2(26, 10), ${size("water1")} * .5 - abs(q - ${middle("water1")}));
        float there = rim.x * rim.y * min(1., u_water);
        if (there < .001) return none;
        vec4 now = u_water < 2. ? mix(${cut("water1")}, ${cut("water2")}, max(0., u_water - 1.)) : mix(${cut("water2")}, ${cut("water3")}, u_water - 2.);
        return mix(none, now, there);
      }
      vec4 scene(vec2 p) {
        vec2 q = p + u_from;
        pixel = length(dFdx(p));
        lod = max(0., log2(pixel * float(textureSize(parts, 0).x) / u_sheet.x) - .4);
        vec3 what = texture(map, q / u_whole).rgb;
        vec2 wave = ripple(q, what.r) * .8;
        vec4 all = river(p + wave, q + wave);
        all.rgb *= 1. + what.r * (noise(q * vec2(.03, .3) + vec2(u_time * .5, -u_time * .8)) - .5) * .34;
        all *= 1. - what.g * .3 * smoothstep(.42, .78, cloud(q * vec2(.0016, .006) + vec2(u_time * .012, 0.)));
        float surface = ${float(wet)} + (noise(vec2(q.x * .05, u_time)) - .5) * 1.6;
        float dry = clamp((surface - q.y) / pixel + .5, 0., 1.);
        all = over(${cut("tug", "q - vec2(0, sin(u_time * .9) * .8)")} * clamp((surface - ${float(Math.round((toY(0, -7.1) - toY(0, -3)) * 10) / 10)} - q.y) / pixel + .5, 0., 1.), all);
        all = over(${cut("barge", `turn(q, vec2(${toX(0)}, ${wet}), u_barge.y) - vec2(0, u_barge.x)`)} * dry, all);
        // The finished middle takes the place of the three pieces. A thin rail that is
        // drawn twice gets brighter, so the joints and the arms bring only concrete.
        vec4 open = all;
        ${three.map((how, i) => `all = over(piece(q, ${how}, ${spot(rest[i], low)}, ${spot(seat[i], deck)}, ${places(`low${i}`)}, ${places(`high${i}`)}), all);`).join("\n        ")}
        all = over(solid(${cut("seam0")}) * u_seams.x, all);
        all = over(solid(${cut("seam1")}) * u_seams.y, all);
        float away = abs(q.x - ${float(toX(0))});
        vec4 span = ${cut("span")};
        if (away > ${float((tip * scale(-half)).toFixed(1))}) span = solid(span) * smoothstep(${float((32 * ppm).toFixed(1))}, ${float((20 * ppm).toFixed(1))}, away);
        all = mix(all, over(span, open), u_joined);
        // The paint lets the light, the shadow and the stains of the concrete through.
        float ink = 0.;
        ${three.map((how, i) => `ink = max(ink, paint(q, ${how}, ${spot(rest[i], low)}, ${i}.));`).join("\n        ")}
        all.rgb *= mix(vec3(1), mix(vec3(.25, .27, .32), vec3(.20, .21, .25), u_night), ink * (.84 + .16 * noise(q * .8)));
        vec3 rope = mix(vec3(.12, .125, .135), vec3(.30, .27, .23), u_night);
        for (int i = 0; i < 4; i++) {
          vec3 h = vec3(u_hooks[i * 3], u_hooks[i * 3 + 1], u_hooks[i * 3 + 2]);
          vec2 top = vec2(h.x, ${toY(deck + 9.1)}), end = vec2(h.y, h.z - ${float(2.4 * ppm)}), side = vec2((top.x - ${float(toX(0))}) * .0087, 0);
          if (abs(q.x - (top.x + end.x) * .5) > 40.) continue;
          float on = max(line(q, top + side, end + side, 1.5), line(q, top - side, end - side, 1.5));
          all = over(vec4(rope, 1) * on, all);
          all = over(${cut("grip", `q - h.yz + vec2(${toX(0)}, ${toY(hung)})`)}, all);
        }
        all = over(${cut("left", "q - vec2(u_rolls.x, 0)")}, all);
        all = over(${cut("right", "q + vec2(u_rolls.y, 0)")}, all);
        all = over(${cut("wire")} * u_joined * step(q.x, mix(${float(toX(-31))}, ${float(toX(31))}, u_wire)), all);
        // At night the train gets brighter while it is under the lamps of the frames.
        vec4 train = ${cut("train", "q - vec2(u_train, 0)")};
        train.rgb = min(train.rgb * (1. + u_night * .5 * smoothstep(${float((34 * ppm).toFixed(1))}, ${float((8 * ppm).toFixed(1))}, away)), train.aaa);
        all = over(train, all);
        // The rail of the pieces is in the picture of the span already. It is needed once more in front of the train.
        all = over(${cut("rails")} * u_joined * train.a, all);
        all = over(${cut("left-near", "q - vec2(u_rolls.x, 0)")}, all);
        all = over(${cut("right-near", "q + vec2(u_rolls.y, 0)")}, all);
        all = over(${cut("front")}, all);
        return over(mix(${cut("signal")}, ${cut("signal2")}, u_green), all);
      }`;
  }

  // From metres to pixels of the wide picture. y is the distance from the track,
  // and what is nearer to the camera is a little larger.
  function lens({ ppm, away, middle, level, eye }) {
    const scale = (y = 0) => (ppm * away) / (away + y);
    return { ppm, scale, toX: (x, y) => middle + x * scale(y), toY: (z, y) => level - (z - eye) * scale(y) };
  }

  // The words are written on a sheet with one row for each piece, and the shader
  // takes them from there as paint. A typed letter is there at once. When the words
  // change places, the old ones fade while the new ones come.
  function writer(canvas) {
    const gl = canvas.getContext("webgl2");
    const sheet = Object.assign(document.createElement("canvas"), { width: ROW.long * ROW.fine, height: ROW.tall * ROW.fine * 3 });
    const old = sheet.cloneNode();
    const pen = sheet.getContext("2d");
    const unit = 7; // the pictures of the scene use the first ones
    const trial = Object.assign(document.createElement("canvas"), { width: 288, height: 192 });
    const look = trial.getContext("2d", { willReadFrequently: true });
    let last = "";
    let before = [];
    let set = []; // text, font and line of each word
    let since = 0; // when the words changed places
    let shown = 1;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM), "words"), unit);

    // How far the letters reach up and down from their line, for a font of 1. Safari
    // measures some scripts too small, so this looks at the ink. Where a browser hides
    // the ink, everything seems to be full, and its own measure has to do.
    function ink(text, family) {
      const { width, height } = trial;
      const font = 32;
      const line = height * 0.6;
      look.clearRect(0, 0, width, height);
      look.font = `700 ${font}px ${family}`;
      look.textAlign = "center";
      look.fillText(text, width / 2, line);
      const seen = look.getImageData(0, 0, width, height).data;
      let first = line;
      let end = line;
      for (let i = 3; i < seen.length; i += 4) {
        if (seen[i] < 9) continue;
        end = Math.floor(i / 4 / width) + 1;
        first = Math.min(first, end - 1);
      }
      if (first > 0 || end < height) return { up: (line - first) / font, down: (end - line) / font };
      const own = look.measureText(text);
      return { up: own.actualBoundingBoxAscent / font, down: own.actualBoundingBoxDescent / font };
    }

    function plan(words, metres, family) {
      const measure = (size) => { pen.font = `700 ${size}px ${family}`; };
      return words.map((word) => {
        const full = metres * ROW.fine;
        measure(full);
        const { text, size } = fit(word, sheet.width * 0.98, (part) => pen.measureText(part).width);
        const { up, down } = ink(text, family);
        const high = full * size;
        measure(high);
        const { less, under } = stand({ up: up * high, down: down * high, capital: pen.measureText("H").actualBoundingBoxAscent }, ROW.side * ROW.fine);
        return { text, font: `700 ${high * less}px ${family}`, under };
      });
    }

    // Whatever somebody writes, the ends of a row stay empty.
    function put() {
      const tall = ROW.tall * ROW.fine;
      pen.textAlign = "center";
      set.forEach(({ text, font, under }, row) => {
        pen.save();
        pen.beginPath();
        pen.rect(0, row * tall + 16, sheet.width, tall - 32);
        pen.clip();
        pen.font = font;
        pen.fillText(text, sheet.width / 2, (row + 0.5) * tall + under);
        pen.restore();
      });
    }

    function keep() {
      const copy = old.getContext("2d");
      copy.clearRect(0, 0, old.width, old.height);
      copy.drawImage(sheet, 0, 0);
    }

    return (words, metres, family, loaded) => {
      const now = [...words, metres.toFixed(2), loaded].join("\n");
      if (now === last && shown === 1) return;
      if (now !== last) {
        if (words.filter((word, row) => word !== before[row]).length > 1) {
          keep();
          since = performance.now();
        }
        last = now;
        before = words;
        set = plan(words, metres, family);
      }
      shown = still() ? 1 : soft(clamp((performance.now() - since) / FADE));
      pen.clearRect(0, 0, sheet.width, sheet.height);
      pen.globalAlpha = 1 - shown;
      pen.drawImage(old, 0, 0);
      pen.globalAlpha = shown;
      put();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
      gl.generateMipmap(gl.TEXTURE_2D);
    };
  }

  const STEP = 4.8; // seconds for one piece, with moving the frame on
  const TOP = 42; // metres in a second
  const AWAKE = 40; // seconds until the water stands still when nobody is there

  function mountPicture(host, { count, words, arrived, closed, done }) {
    const facts = { ...window.Site.data.bridge, lean: LEAN };
    const see = lens(facts);
    const near = see.scale(-facts.half);
    const areas = [...host.querySelectorAll("[data-bridge-piece]")];
    const family = getComputedStyle(host).getPropertyValue("--font-heading");
    const [WAIT, OVER, AWAY, ENTER] = [facts.nose, facts.length + 26, facts.length + 100, -120];
    const boat = { deck: 0, tilt: 0, up: 0, over: 0 };
    let work = 0; // how far the building site is
    let pace = 0;
    let nose = WAIT;
    let speed = 0;
    let goal = WAIT;
    let trips = 0; // a train may cross when the bridge is finished
    let greeting = !still(); // the first piece is lifted a little and put back
    let idle = 0;
    let told = 0;
    let write = null;
    let metre = 0; // on the screen, at the front of the bridge
    let loaded = false;

    const view = (name, [x, y, width, height], focus) => ({
      size: [width, height],
      focus,
      images: { plate: `${name}-{light}{size}.webp`, map: "map.webp", parts: "parts-{light}{size}.webp" },
      data: { from: [x, y], whole: facts.size, sheet: facts.sheet },
    });
    const live = scene(host, {
      views: { wide: view("wide", [0, 0, ...facts.size], [0.68, 0.92]), tall: view("tall", facts.tall, [0.35, 1]) }, // as --focus in bridge.css
      shader: shaderFor(facts, see),
      values: { rolls: [0, 0], barge: [0, 0], seams: [0, 0], one: [0, 0, 0, 0], two: [0, 0, 0, 0], three: [0, 0, 0, 0], hooks: new Array(12).fill(0), water: 0, train: 0, joined: 0, wire: 0, green: 0 },
      tick,
      ready: wake,
    });
    if (!live) return null;

    // The bridge stays closed while a train is on it.
    function wanted() {
      if (nose > WAIT + 1 && nose - facts.length < facts.tip + 4) return 3;
      if (greeting && !count()) return 0.15;
      return count();
    }

    function build(seconds) {
      const to = wanted();
      const way = to - work;
      const hurry = (1 + 0.5 * Math.max(0, Math.abs(way) - 1)) * (trips ? 1.7 : 1);
      pace += ((Math.sign(way) * hurry) / STEP - pace) * (1 - Math.exp(-seconds * 6));
      const next = work + pace * seconds;
      const there = way === 0 || ((next - to) * way >= 0 && pace * way > 0);
      work = there ? to : Math.max(0, Math.min(3, next));
      if (!there) return;
      pace = 0;
      greeting = false;
    }

    // The barge is heavy and swings a little after each change.
    function swim(seconds) {
      const to = afloat(work, facts);
      for (const [key, fast] of [["deck", "up"], ["tilt", "over"]]) {
        boat[fast] += ((to[key] - boat[key]) * 7 - boat[fast] * 1.6) * seconds;
        boat[key] += boat[fast] * seconds;
      }
    }

    function drive(seconds) {
      const way = goal - nose;
      const top = Math.sign(way) * Math.min(TOP, Math.sqrt(2 * 9 * Math.abs(way)));
      speed += (top - speed) * (1 - Math.exp(-seconds * 1.6));
      nose += speed * seconds;
      if (Math.abs(way) > 0.05 || Math.abs(speed) > 0.6) return;
      nose = goal;
      speed = 0;
    }

    // One train waits, crosses and stands on the other side. It leaves when the
    // bridge is opened again or the button is pressed again, and the next one
    // comes.
    function direct() {
      if (count() < 3) trips = 0;
      if (goal === WAIT && trips && work === 3) {
        goal = OVER;
        trips = 0;
      } else if (nose === OVER && (trips || count() < 3)) goal = AWAY;
      else if (nose === AWAY) {
        nose = ENTER;
        goal = WAIT;
      }
    }

    // With less motion everything is simply in its place.
    function jump() {
      work = count();
      pace = speed = 0;
      greeting = false;
      Object.assign(boat, afloat(work, facts), { up: 0, over: 0 });
      if (work < 3) nose = WAIT;
      else if (trips) nose = OVER;
      goal = nose;
      trips = 0;
    }

    function set() {
      if (!live.view) return;
      const now = site(work, facts, boat);
      const to = live.values;
      [to.one, to.two, to.three] = now.pieces.map(({ x, z, tilt, up }, i) => [(x - facts.rest[i]) * near, (facts.low - z) * near, tilt, up]);
      to.barge = [(facts.float * 3 - boat.deck) * near, boat.tilt];
      to.rolls = now.rolls.map((metres) => metres * see.ppm);
      to.hooks = now.hooks.flatMap(({ top, x, z }) => [see.toX(top), see.toX(x), see.toY(z)]);
      to.water = Math.max(0, Math.min(3, boat.deck / facts.float));
      to.seams = now.seams;
      to.joined = now.joined;
      to.wire = now.wire;
      // As on a real line, the signal goes back to red behind the train.
      to.green = now.closed && nose < WAIT + 5 ? 1 : 0;
      to.train = (nose - facts.drawn) * see.scale(-1.6);
      letter(now.pieces);
      tell(now.closed);
    }

    // On a phone the letters are a little larger, so that they can still be read.
    // A piece can be pressed too, so a clear area lies on each of them.
    function letter(pieces) {
      const [left, top] = live.view.data.from;
      if (metre !== live.frame.scale * near) {
        metre = live.frame.scale * near;
        host.style.setProperty("--metre", `${metre.toFixed(3)}px`);
      }
      write ||= writer(live.canvas);
      write(words(), Math.min(2.3, Math.max(1.95, 10.5 / metre)), family, loaded);
      areas.forEach((area, i) => {
        const { x, z, tilt } = pieces[i];
        const at = live.spot(see.toX(x, -facts.half) - left, see.toY(z, -facts.half) - top);
        area.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translateX(-50%) rotate(${tilt.toFixed(4)}rad)`;
      });
    }

    function tell(isClosed) {
      const now = !isClosed ? 0 : nose - facts.length > facts.tip + 4 && goal !== WAIT ? 2 : 1;
      if (now === told) return;
      told = now;
      [arrived, closed, done][now]();
    }

    function tick(seconds) {
      idle += seconds;
      if (still()) jump();
      else {
        build(seconds);
        swim(seconds);
        direct();
        drive(seconds);
      }
      set();
      return !still() && (idle < AWAKE || work !== wanted() || nose !== goal);
    }

    function wake() {
      idle = 0;
      if (still()) {
        jump();
        set();
        live.repaint();
      } else live.start();
    }

    document.fonts?.load(`700 20px ${family}`).then(() => {
      loaded = true;
      wake();
    }, () => {});
    host.addEventListener("pointermove", wake);
    onTheme(wake);
    new ResizeObserver(set).observe(host);
    return {
      wake,
      go() {
        trips = 1;
        wake();
      },
    };
  }

  /* The page */

  function mount(host) {
    const section = host.parentElement;
    const form = section.querySelector("form");
    const fields = { name: form.elements.name, topic: form.elements.subject, message: form.elements.body };
    const areas = [...host.querySelectorAll("[data-bridge-piece]")];
    const notes = [...section.querySelectorAll("[data-bridge-note]")];
    const copy = section.querySelector("[data-bridge-copy]");
    const news = section.querySelector("[data-bridge-news]");
    const [title, line] = section.querySelector("h1").childNodes;
    const first = [title.textContent, line.textContent];
    const done = ["The train is on my side now.", "Thank you for the bridge."];
    let order = [];
    let asked = ""; // the empty fields that the page has asked for
    let sent = ""; // the note after the mail app was opened
    let pressed = -Infinity;
    let picture = null;

    const values = () => Object.fromEntries(FIELDS.map((key) => [key, fields[key].value]));
    const missing = () => FIELDS.filter((key) => !order.includes(key));

    function headline([top, below]) {
      title.textContent = top;
      line.textContent = below;
      section.toggleAttribute("data-done", top !== first[0]);
    }

    function read() {
      order = orderOf(order, values());
      copy.dataset.copy = fields.message.value.trim();
      say();
      stretch();
      paints(order, values()).forEach(({ key, text }, i) => Object.assign(areas[i].dataset, { key, words: text }));
      if (picture) picture.wake();
      else if (picture === null) finish(order.length === 3);
    }

    // Without WebGL, or when the browser takes it away, a still picture shows the
    // finished bridge.
    function finish(yes) {
      if (!yes) headline(first);
      host.querySelectorAll(".scene__still source, .scene__still img").forEach((image) => {
        const key = image.srcset ? "srcset" : "src";
        const address = image[key].replace(/(open|still)-(?=wide|tall)/, yes ? "still-" : "open-");
        if (image[key] !== address) image[key] = address;
      });
    }

    function say() {
      const gone = asked ? missing() : [];
      const now = gone.length ? "missing" : sent || "before";
      form.toggleAttribute("data-asked", Boolean(asked));
      FIELDS.forEach((key) => fields[key].setAttribute("aria-invalid", gone.includes(key)));
      notes.forEach((note) => {
        note.hidden = note.dataset.bridgeNote !== now;
      });
      // The same words again would be read out with every letter.
      const ask = notes.find((note) => note.dataset.bridgeNote === "missing");
      if (gone.length && ask.textContent !== askFor(gone)) ask.textContent = askFor(gone);
    }

    // One line stands in the middle of its field, as in the other two. A long message
    // gets two more lines, and the desk rises over the water for them, so nothing in
    // the picture moves.
    function stretch() {
      const field = fields.message;
      const over = () => field.scrollHeight - field.clientHeight;
      section.style.setProperty("--more", "0px");
      field.style.paddingTop = "1.0625rem";
      if (over() > 0) field.style.paddingTop = "";
      const more = Math.min(over(), 2 * parseFloat(getComputedStyle(field).lineHeight));
      section.style.setProperty("--more", `${Math.max(0, Math.round(more))}px`);
    }

    // On a phone the form shows one field at a time.
    function go(step) {
      form.dataset.step = step;
      stretch();
      fields[FIELDS[step]].focus();
    }

    // The next field that is still empty, or the last one with the button.
    function onward() {
      const here = Number(form.dataset.step);
      const next = FIELDS.findIndex((key, i) => i > here && !filled(fields[key].value));
      go(next < 0 ? FIELDS.length - 1 : next);
    }

    // The mail app opens on the press itself, whatever the picture does. The button
    // takes the focus, which closes the keyboard of a phone, so the train can be seen.
    function send() {
      const { link, copied } = mailFor(values(), /Windows/.test(navigator.userAgent));
      sent = order.includes("message") ? "after" : "empty";
      if (copied) navigator.clipboard?.writeText(fields.message.value.trim()).then(() => { sent = "long"; say(); }, () => {});
      const way = Object.assign(document.createElement("a"), { href: link, hidden: true });
      document.body.append(way);
      way.click();
      way.remove();
      form.dataset.step = FIELDS.length - 1;
      form.querySelector("[type=submit]").focus({ preventScroll: true });
      if (order.length < 3) return;
      if (picture) picture.go();
      else headline(done);
    }

    // The first press with an empty field says what is missing and goes there. If it
    // stays empty, the next one writes the email without it. A double press or a held
    // key counts once.
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const again = event.timeStamp - pressed < 900;
      pressed = event.timeStamp;
      if (again) return;
      read();
      const gone = missing().join();
      asked = gone === asked ? "" : gone;
      if (asked) go(FIELDS.indexOf(missing()[0]));
      else send();
      say();
    });

    form.addEventListener("click", ({ target }) => {
      if (target.closest("[data-bridge-next]")) onward();
      else if (target.closest("[data-bridge-back]")) go(Number(form.dataset.step) - 1);
    });

    fields.name.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      go(1);
    });

    host.addEventListener("click", ({ target }) => {
      const area = target.closest("[data-bridge-piece]");
      if (area) go(FIELDS.indexOf(area.dataset.key));
    });

    // The keyboard of a phone covers half of the screen. Then the field stands right
    // above it, with the button beside it and the gap of the bridge over both.
    function raise() {
      const eye = window.visualViewport;
      if (eye.height > 560 || eye.scale > 1.05 || !form.contains(document.activeElement)) return;
      const below = () => form.getBoundingClientRect().bottom + 10 - eye.offsetTop - eye.height;
      const frames = host.getBoundingClientRect().bottom - 46 * parseFloat(host.style.getPropertyValue("--metre") || 0);
      if (below() <= 0 && frames >= eye.offsetTop + section.offsetTop) return;
      form.scrollIntoView({ block: "end", behavior: "instant" });
      window.scrollBy({ top: Math.round(below()), behavior: "instant" });
    }

    window.visualViewport.addEventListener("resize", raise);
    window.addEventListener("resize", stretch);
    form.addEventListener("focusin", () => requestAnimationFrame(raise));
    form.addEventListener("input", () => {
      sent = "";
      pressed = -Infinity;
      read();
    });
    form.addEventListener("change", read);
    window.addEventListener("pageshow", read);
    document.fonts?.ready.then(read);

    picture = mountPicture(host, {
      count: () => order.length,
      words: () => areas.map((area) => area.dataset.words),
      arrived() { headline(first); },
      closed() {
        headline(first);
        news.textContent = "The bridge is finished and the signal is green.";
      },
      done() {
        headline(done);
        news.textContent = done[0];
      },
    });
    host.querySelector("canvas")?.addEventListener("webglcontextlost", () => {
      picture = null;
      read();
    });
    read();
    return Boolean(picture);
  }

  figure("bridge", mount);
})();

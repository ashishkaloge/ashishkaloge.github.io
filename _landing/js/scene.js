// Realistic pictures that move. A scene is one rendered picture with a few live
// layers, put together by a small shader on the graphics chip. The same picture
// stands in the page as an image, for visitors without JavaScript or WebGL.
//
// Site.scene(host, {
//   views: { wide: { size, focus, images, data }, tall: { ... } },
//   shader: "vec4 scene(vec2 p) { ... }",   p is a point in picture pixels
//   values: { name: number or list },       live numbers, `u_name` in the shader
//   tick(seconds, scene) { ... },           return false when nothing moves
// })
//
// In an image address {light} becomes day or night and {size} becomes "" or
// "-half". Colours are premultiplied, and the sky is transparent, so a scene
// melts into the page in both themes. An image that ends in -raw.webp holds one
// exact number for each pixel, which raw(image, at) reads.
(function () {
  "use strict";

  const { loop, onTheme, still } = window.Site;
  const dark = window.matchMedia("(prefers-color-scheme: dark)");

  const VERTEX = `#version 300 es
    in vec2 corner;
    uniform vec4 u_frame;
    out vec2 v_place;
    void main() {
      v_place = u_frame.xy + (corner * vec2(.5, -.5) + .5) * u_frame.zw;
      gl_Position = vec4(corner, 0., 1.);
    }`;

  // Every shader can use these.
  const PRELUDE = `#version 300 es
    precision highp float;
    precision highp sampler2D;
    in vec2 v_place;
    out vec4 o_color;
    uniform vec2 u_size;
    uniform vec2 u_look;
    uniform float u_time;
    uniform float u_weight;
    uniform float u_night;
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * .1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float cloud(vec2 p) {
      return noise(p) * .5 + noise(p * 2.03 + 7.1) * .25 + noise(p * 4.1 + 3.7) * .15 + noise(p * 8.3 + 1.9) * .1;
    }
    vec4 over(vec4 top, vec4 under) { return top + under * (1. - top.a); }
    // An image at a place from 0 to 1, and nothing outside of it.
    vec4 inside(sampler2D image, vec2 at) {
      vec2 in_ = step(vec2(0), at) * step(at, vec2(1));
      return texture(image, at, -.4) * in_.x * in_.y;
    }
    // A layer that lies on the picture at box (x, y, width, height).
    vec4 layer(sampler2D image, vec2 p, vec4 box) { return inside(image, (p - box.xy) / box.zw); }
    // A layer that slides along a line seen at an angle. See Site.matrix.
    vec4 laid(sampler2D image, vec2 p, mat3 place) {
      vec3 at = place * vec3(p, 1.);
      return inside(image, at.xy / at.z);
    }
    // One picture out of a sheet with several, in grid columns and rows, at time t.
    vec4 frames(sampler2D sheet, vec2 at, vec2 grid, float t) {
      float n = grid.x * grid.y, a = mod(floor(t), n), b = mod(a + 1., n);
      vec2 in_ = clamp(at, .004, .996);
      vec4 first = texture(sheet, (vec2(mod(a, grid.x), floor(a / grid.x)) + in_) / grid);
      vec4 second = texture(sheet, (vec2(mod(b, grid.x), floor(b / grid.x)) + in_) / grid);
      vec2 out_ = step(vec2(0), at) * step(at, vec2(1));
      return mix(first, second, fract(t)) * out_.x * out_.y;
    }
    // An exact number from 0 to 1 out of a -raw image, smooth between its pixels.
    float raw(sampler2D image, vec2 at) {
      ivec2 size = textureSize(image, 0);
      vec2 p = clamp(at, 0., 1.) * vec2(size) - .5, f = fract(p);
      ivec2 a = ivec2(floor(p));
      vec4 four;
      for (int i = 0; i < 4; i++) {
        vec2 two = texelFetch(image, clamp(a + ivec2(i & 1, i >> 1), ivec2(0), size - 1), 0).rg * 255.;
        four[i] = (two.r * 256. + two.g) / 65535.;
      }
      return mix(mix(four.x, four.y, f.x), mix(four.z, four.w, f.x), f.y);
    }
    // How far ripples move a point of the picture. wet is 0 on land and 1 on water.
    vec2 ripple(vec2 p, float wet) {
      vec2 a = vec2(noise(p * vec2(.045, .17) + vec2(u_time * .33, u_time * .55)), noise(p * vec2(.05, .19) + vec2(9. - u_time * .41, u_time * .3)));
      return (a - .5) * vec2(3., 6.) * wet;
    }
    `;

  const MAIN = `
    void main() { o_color = scene(v_place) * u_weight; }`;

  function program(gl, shader) {
    const made = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, PRELUDE + shader + MAIN]]) {
      const part = gl.createShader(type);
      gl.shaderSource(part, source);
      gl.compileShader(part);
      if (!gl.getShaderParameter(part, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(part));
      gl.attachShader(made, part);
    }
    gl.bindAttribLocation(made, 0, "corner");
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(made));
    return made;
  }

  async function picture(address) {
    const answer = await fetch(address);
    if (!answer.ok) throw new Error(`${address} answered ${answer.status}`);
    return createImageBitmap(await answer.blob(), { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" });
  }

  // The part of the picture that shows when it covers a box, like
  // object-fit: cover with object-position in CSS.
  function cover([width, height], [across, down], box) {
    const scale = Math.max(box.width / width, box.height / height);
    const shown = [box.width / scale, box.height / scale];
    return { x: (width - shown[0]) * across, y: (height - shown[1]) * down, width: shown[0], height: shown[1], scale };
  }

  function night() {
    const { theme } = document.documentElement.dataset;
    return theme ? theme === "dark" : dark.matches;
  }

  function scene(host, { views, shader, values = {}, tick, ready }) {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, depth: false });
    if (!gl) return null;

    const base = host.dataset.assets || "";
    const made = program(gl, shader);
    const places = new Map();
    const textures = new Map();
    const box = { width: 0, height: 0 };
    const look = { x: 0, y: 0, toX: 0, toY: 0 };
    const marks = [...host.querySelectorAll("[data-at]")];
    let view = null;
    let name = "";
    let frame = null;
    let light = night() ? "night" : "day";
    let now = ""; // the set of pictures on the screen
    let before = ""; // the one that fades out
    let fade = 1;
    let time = 0;
    let quality = 1;
    let slow = 0;
    let shown = false;
    let greeted = false;
    let near = false;
    let latest = 0; // only the newest request for pictures counts
    let leaving = 0;

    gl.useProgram(made);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    function place(key) {
      if (!places.has(key)) places.set(key, gl.getUniformLocation(made, key));
      return places.get(key);
    }

    function send(key, value) {
      const at = place(key);
      if (!at) return;
      if (typeof value === "number") gl.uniform1f(at, value);
      else if (value.length === 9) gl.uniformMatrix3fv(at, true, value);
      else if (value.length <= 4) gl[`uniform${value.length}fv`](at, value);
      else gl.uniform1fv(at, value);
    }

    // The set of pictures for this view, light and screen, such as "wide night -half".
    function wanted() {
      const small = box.width * Math.min(devicePixelRatio, 2) < frame.width * 0.62;
      return `${name} ${light} ${small ? "-half" : ""}`;
    }

    async function texture(url) {
      if (textures.has(url)) return textures.get(url);
      const waiting = picture(url).then((image) => {
        const made = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, made);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        // The two bytes of a -raw image are one number, so they must not be blended.
        const exact = url.endsWith("-raw.webp");
        if (!exact) gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, exact ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, exact ? gl.NEAREST : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        image.close();
        return made;
      });
      textures.set(url, waiting);
      waiting.catch(() => textures.delete(url));
      return waiting;
    }

    // Every set is a list of [name, texture, address].
    const sets = new Map();
    function gather(set) {
      const [which, when, size] = set.split(" ");
      return Promise.all(Object.entries(views[which].images).map(async ([label, image]) => {
        const url = base + image.replace("{light}", when).replace("{size}", size);
        return [label, await texture(url), url];
      }));
    }

    // Give back the pictures that the set on the screen does not need.
    function free() {
      const used = new Set((sets.get(now) || []).map(([, , url]) => url));
      for (const set of [...sets.keys()]) if (set !== now) sets.delete(set);
      for (const [url, waiting] of [...textures]) {
        if (used.has(url)) continue;
        textures.delete(url);
        waiting.then((made) => gl.deleteTexture(made), () => {});
      }
    }

    // Show the still picture again.
    function hide() {
      shown = false;
      now = before = "";
      delete host.dataset.live;
    }

    // A scene far from the screen gives everything back, because a page with
    // several of them would fill the memory of a phone.
    function leave() {
      latest += 1;
      hide();
      canvas.width = canvas.height = 1;
      free();
    }

    function paint(set, weight) {
      if (!sets.has(set) || !weight) return;
      sets.get(set).forEach(([label, texture], i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(place(label), i);
      });
      gl.uniform1f(place("u_weight"), weight);
      gl.uniform1f(place("u_night"), set.includes(" night ") ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function draw() {
      if (!shown || !frame || gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(place("u_frame"), frame.x, frame.y, frame.width, frame.height);
      gl.uniform2fv(place("u_size"), view.size);
      gl.uniform2f(place("u_look"), look.x, look.y);
      gl.uniform1f(place("u_time"), time);
      for (const [key, value] of Object.entries(view.data || {})) send(`u_${key}`, value);
      for (const [key, value] of Object.entries(values)) send(`u_${key}`, value);
      paint(before, 1 - fade);
      paint(now, before ? fade : 1);
    }

    let queued = 0;
    function repaint() {
      queued ||= requestAnimationFrame(() => {
        queued = 0;
        draw();
      });
    }

    // Labels keep their place on the picture, and their text stays inside it.
    function pin() {
      marks.forEach((mark) => {
        const at = view.marks?.[mark.dataset.at];
        const x = at && (at[0] - frame.x) * frame.scale;
        mark.hidden = !at || x < 0 || x > box.width;
        if (mark.hidden) return;
        mark.style.left = `${x}px`;
        mark.style.top = `${(at[1] - frame.y) * frame.scale}px`;
        const half = (mark.firstElementChild?.offsetWidth || 0) / 2 + 12;
        mark.style.setProperty("--nudge", `${Math.max(half - x, 0) || Math.min(box.width - half - x, 0)}px`);
      });
    }

    // Move the part that shows, for a picture that is wider or taller than its box.
    function aim(focus) {
      if (!view || (view.focus?.[0] === focus[0] && view.focus?.[1] === focus[1])) return;
      view.focus = focus;
      frame = cover(view.size, focus, box);
      pin();
      repaint();
    }

    function fit() {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      Object.assign(box, { width, height });
      const shape = views.tall && width < height ? "tall" : "wide";
      if (shape !== name) {
        name = shape;
        view = views[name];
        hide();
      }
      frame = cover(view.size, view.focus || [0.5, 0.5], box);
      const sharp = Math.min(devicePixelRatio || 1, 2, (view.size[0] * 1.15) / (width * (view.size[0] / frame.width))) * quality;
      canvas.width = Math.round(width * sharp);
      canvas.height = Math.round(height * sharp);
      pin();
      show();
    }

    // Load what is missing, then show it. Until then the last picture stays, or
    // the still one.
    async function show() {
      if (!near || !name) return;
      const set = wanted();
      if (!sets.has(set)) {
        const mine = (latest += 1);
        try {
          const got = await gather(set);
          if (mine !== latest || set !== wanted()) return;
          sets.set(set, got);
        } catch (error) {
          if (mine === latest) console.error("A scene keeps its last picture", error);
          return;
        }
      }
      if (before === set) before = "";
      now = set;
      if (!shown) {
        shown = true;
        fit();
        draw();
        host.dataset.live = "";
        if (!greeted) ready?.(api);
        greeted = true;
      }
      if (before) run.start();
      else free();
      draw();
    }

    function step(seconds) {
      time += seconds;
      let moving = false;
      if (before && before !== now) {
        fade = Math.min(1, fade + seconds / 0.9);
        if (fade === 1) {
          before = "";
          free();
        }
        moving = true;
      }
      if (still()) Object.assign(look, { toX: look.x, toY: look.y });
      const ease = 1 - Math.exp(-seconds * 5);
      look.x += (look.toX - look.x) * ease;
      look.y += (look.toY - look.y) * ease;
      if (Math.hypot(look.toX - look.x, look.toY - look.y) > 0.002) moving = true;
      if (tick && tick(seconds, api) !== false) moving = true;
      draw();
      // A slow graphics chip gets a smaller canvas instead of a jerky picture.
      slow = seconds > 0.03 ? slow + 1 : Math.max(0, slow - 0.25);
      if (slow > 40 && quality > 0.6) {
        quality *= 0.75;
        slow = 0;
        fit();
      }
      return moving;
    }

    const run = loop(host, step);

    const api = {
      canvas,
      values,
      look,
      get frame() { return frame; },
      get view() { return view; },
      get name() { return name; },
      get night() { return light === "night"; },
      get time() { return time; },
      aim,
      repaint,
      start: () => run.start(),
      stop: () => run.stop(),
      // From a pointer event to a point in the picture, and back to the page.
      point(event) {
        const at = host.getBoundingClientRect();
        return { x: frame.x + (event.clientX - at.left) / frame.scale, y: frame.y + (event.clientY - at.top) / frame.scale };
      },
      spot(x, y) {
        return { x: (x - frame.x) * frame.scale, y: (y - frame.y) * frame.scale };
      },
    };

    host.prepend(canvas);
    new ResizeObserver(fit).observe(host);
    onTheme(() => {
      const next = night() ? "night" : "day";
      if (next === light) return;
      before = still() ? "" : now;
      fade = 0;
      light = next;
      show();
    });
    canvas.addEventListener("webglcontextlost", () => {
      run.stop();
      canvas.remove();
      delete host.dataset.live;
    });
    if (window.matchMedia("(hover: hover)").matches) {
      host.addEventListener("pointermove", (event) => {
        if (still()) return;
        const at = host.getBoundingClientRect();
        look.toX = ((event.clientX - at.left) / at.width) * 2 - 1;
        look.toY = ((event.clientY - at.top) / at.height) * 2 - 1;
        run.start();
      });
    }
    new IntersectionObserver((entries) => {
      near = entries.at(-1).isIntersecting;
      clearTimeout(leaving);
      if (near) fit();
      else leaving = setTimeout(leave, 4000);
    }, { rootMargin: "120% 0px" }).observe(host);
    fit();
    return api;
  }

  // Pull something in a scene. `start` gets the point in the picture and returns
  // false if there is nothing to hold there. A finger that moves up or down still
  // scrolls the page, because the host has `touch-action: pan-y`.
  function pull(host, live, { start, move, end }) {
    let held = null;
    host.addEventListener("pointerdown", (event) => {
      if (event.button || held || event.target.closest("a, button, input, label")) return;
      const at = live.point(event);
      if (start?.(at, event) === false) return;
      held = event.pointerId;
      host.setPointerCapture(held);
      host.classList.add("is-held");
      live.start();
    });
    host.addEventListener("pointermove", (event) => {
      if (event.pointerId === held) move?.(live.point(event), event);
    });
    for (const name of ["pointerup", "pointercancel"]) {
      host.addEventListener(name, (event) => {
        if (event.pointerId !== held) return;
        held = null;
        host.classList.remove("is-held");
        end?.(live.point(event), event);
      });
    }
  }

  // Three by three matrices as flat lists, row by row.
  const matrix = {
    times: (a, b) => a.map((_, i) => a[i - (i % 3)] * b[i % 3] + a[i - (i % 3) + 1] * b[(i % 3) + 3] + a[i - (i % 3) + 2] * b[(i % 3) + 6]),
    turned(m) {
      const [a, b, c, d, e, f, g, h, i] = m;
      const size = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
      return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((value) => value / size);
    },
    apply: (m, x, y) => {
      const w = m[6] * x + m[7] * y + m[8];
      return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
    },
  };

  Object.assign(window.Site, { scene, pull, matrix, cover });
})();

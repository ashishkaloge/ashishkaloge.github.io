// The first screen. A train crosses a steel arch over a river, with a dam, a
// canal, a town and a tunnel around it. The train is a picture of its own that
// slides along the line of the track, so it can be pulled by hand.
(function () {
  "use strict";

  const { figure, matrix, pull, scene, still } = window.Site;
  const { apply, times, turned } = matrix;
  const { length, at: DRAWN, train, views } = window.Site.data.valley;

  const START = -20; // where the still picture has the nose of the train, in metres
  const REST = 96; // where the train waits for a hand
  const FROM = -258; // the nose of a train that is about to come into the picture
  const TO = 396; // the last coach is in the tunnel
  const TOP = 62; // metres in a second
  const PAUSE = 1.6; // seconds between a train that has left and the next one
  const AWAKE = 45; // seconds until the water stands still when nobody is there
  const DECK = 100;

  const shader = `
    uniform sampler2D plate, map, front, train;
    uniform mat3 u_rail;
    uniform vec4 u_edge;
    vec4 scene(vec2 p) {
      vec3 what = texture(map, p / u_size).rgb;
      vec2 q = p - u_look * (what.r - .55) * vec2(9., 5.);
      what = texture(map, q / u_size).rgb;
      vec4 land = texture(plate, (q + ripple(q, what.g * what.r)) / u_size, -.6);
      float light = noise(q * vec2(.09, .42) + vec2(u_time * .6, -u_time * 1.1));
      land.rgb *= 1. + what.g * (light - .5) * .5 * what.r;
      float falling = cloud(vec2(q.x * .21, q.y * .035 - u_time * 1.7));
      land.rgb *= mix(1., .62 + .8 * falling, what.b);
      // A thin mist drifts over the far hills. It only takes colour away, so it
      // is white in the light theme and black in the dark one.
      float far = smoothstep(.40, .10, what.r) * step(.001, what.r);
      land *= 1. - far * .55 * smoothstep(.42, .72, cloud(q * vec2(.0011, .0032) + vec2(u_time * .009, 0.)));
      vec2 rail = q + u_look * .02;
      return over(laid(train, rail, u_rail) * (1. - layer(front, q, u_edge).r), land);
    }`;

  // Where a point on the side of the train, x metres along the track and z
  // metres up, lies in a picture. And back, for a pointer on the line of the rails.
  function along(plane, px, z = DECK + 2) {
    const [a, b, c, , , , g, h, i] = plane;
    return (px * (h * z + i) - b * z - c) / (a - px * g);
  }

  const box = [1 / train.box[2], 0, -train.box[0] / train.box[2], 0, 1 / train.box[3], -train.box[1] / train.box[3], 0, 0, 1];
  const strip = times(box, views.wide.plane);

  // The matrix from a picture to the train layer, when the nose is at `nose`.
  function rail(plane, nose) {
    return times(times(strip, [1, 0, DRAWN - nose, 0, 1, 0, 0, 0, 1]), turned(plane));
  }

  // The speed that brings a train softly to `goal`. It brakes at 4 metres in a
  // second for each second, like a real one that is in a hurry.
  function approach(nose, goal) {
    const way = goal - nose;
    return Math.sign(way) * Math.min(TOP, Math.sqrt(2 * 4 * Math.abs(way)));
  }

  function mount(host) {
    const section = host.parentElement;
    const names = [...section.querySelectorAll("[data-valley-place]")];
    const handle = host.querySelector("[data-valley-train]");
    const hint = host.querySelector("[data-valley-hint]");
    let nose = START;
    let speed = 0;
    let goal = still() ? START : REST;
    let wait = 0;
    let held = null;
    let used = false;
    let idle = 0;

    const pictures = Object.fromEntries(Object.entries(views).map(([name, { size, plane, front, focus }]) => [name, {
      size, focus, plane,
      images: { plate: `${name}-{light}{size}.webp`, map: `${name}-map.webp`, front: `${name}-front.webp`, train: "train-{light}.webp" },
      data: { edge: front },
    }]));

    const live = scene(host, { views: pictures, shader, values: { rail: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, tick, ready: () => (still() ? set() : live.start()) });
    if (!live) return false;

    // The name of the place that the train has just passed.
    function near() {
      const seen = names.filter((name) => Number(name.dataset.valleyPlace) <= nose);
      return nose < TO - length / 2 ? seen.at(-1) : null;
    }

    function set() {
      const { plane } = live.view;
      live.values.rail = rail(plane, nose);
      const [left, top] = apply(plane, nose - length, DECK + 6);
      const [right, bottom] = apply(plane, nose, DECK);
      const a = live.spot(left, Math.min(top, apply(plane, nose, DECK + 6)[1]));
      const b = live.spot(right, bottom);
      handle.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px)`;
      handle.style.width = `${(b.x - a.x).toFixed(1)}px`;
      handle.style.height = `${(b.y - a.y).toFixed(1)}px`;
      const place = near();
      names.forEach((name) => name.toggleAttribute("data-near", name === place));
      handle.setAttribute("aria-valuenow", Math.round(nose));
      handle.setAttribute("aria-valuetext", place ? place.querySelector("strong").textContent : "Out of sight");
      hint.classList.toggle("is-gone", used || nose < 0 || nose > 200);
    }

    function tick(seconds) {
      idle += seconds;
      if (held) {
        const wanted = Math.max(FROM, Math.min(TO, held.nose + along(live.view.plane, held.x) - held.from));
        speed = (wanted - nose) / Math.max(seconds, 1 / 120) * 0.25 + speed * 0.75;
        nose = wanted;
      } else if (still()) {
        speed = wait = 0;
        goal = nose;
      } else if (wait > 0) {
        wait -= seconds;
        if (wait <= 0) nose = FROM;
      } else {
        speed += (approach(nose, goal) - speed) * (1 - Math.exp(-seconds * 2.2));
        nose += speed * seconds;
        if (Math.abs(goal - nose) < 0.05 && Math.abs(speed) < 0.5) {
          nose = goal;
          speed = 0;
        }
        if (nose >= TO) leave();
      }
      set();
      return Boolean(held) || wait > 0 || speed !== 0 || (!still() && idle < AWAKE);
    }

    // The train is in the tunnel, and the next one comes from the other side.
    function leave() {
      nose = TO;
      speed = 0;
      goal = REST;
      wait = PAUSE;
    }

    function wake() {
      idle = 0;
      if (!still()) live.start();
    }

    pull(host, live, {
      start({ x }) {
        idle = 0;
        if (wait > 0) {
          wait = 0;
          nose = FROM;
        }
        held = { x, from: along(live.view.plane, x), nose };
      },
      move({ x }) {
        held.x = x;
        used = true;
      },
      end() {
        held = null;
        idle = 0;
        speed = Math.max(-TOP, Math.min(TOP, speed));
        // A good push sends the train into the tunnel. Otherwise it rolls out.
        const rolls = nose + (speed * Math.abs(speed)) / 8;
        goal = rolls > 230 ? TO + 1 : Math.max(-60, rolls);
      },
    });

    handle.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 40, ArrowUp: 40, ArrowLeft: -40, ArrowDown: -40, PageUp: 120, PageDown: -120 }[event.key];
      if (step) goal = Math.max(-60, Math.min(TO + 1, (speed ? goal : nose) + step));
      else if (event.key === "Home") goal = -60;
      else if (event.key === "End") goal = TO + 1;
      else return;
      event.preventDefault();
      used = true;
      idle = 0;
      if (still()) {
        nose = Math.min(goal, 250);
        set();
        live.repaint();
      } else live.start();
    });

    host.addEventListener("pointermove", wake);
    new ResizeObserver(() => live.view && set()).observe(host);
    return true;
  }

  figure("valley", mount);
  window.Site.valley = { along, approach, rail };
})();

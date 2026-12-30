// A recorded match of Bot Brawl, replayed by the rules of the game. The visitor
// can also take over the first trail and try to last longer than Claude did.
(function () {
  "use strict";

  const OPEN = 0;
  const WALL = 1;
  const TRAIL = 2; // The first bot leaves 2 in every cell it enters, the second leaves 3.
  const STEP = { u: [0, -1], r: [1, 0], d: [0, 1], l: [-1, 0] };
  const BACK = { u: "d", r: "l", d: "u", l: "r" };

  // test/duel.test.mjs searches every path Claude could have taken. From tick 98
  // exactly one still goes past the end of the recording, and from tick 99 none
  // does. So nobody takes over later than that.
  const LAST_CHANCE = 98;
  const WAY_OUT = "drurrrrdd";
  const FRESH_START = 75;

  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const isDash = (letter) => letter !== letter.toLowerCase();

  // Distance from the nearest edge. Ring 0 is the outermost one.
  const ringOf = ({ width, height }, x, y) => Math.min(x, y, width - 1 - x, height - 1 - y);

  function begin(match) {
    const { width, height } = match.grid;
    const cells = new Uint8Array(width * height);
    match.walls.forEach(([x, y]) => { cells[y * width + x] = WALL; });
    const bots = match.players.map(({ start: [x, y], moves }, i) => {
      cells[y * width + x] = TRAIL + i;
      return { x, y, way: moves[0].toLowerCase(), moved: [], crash: null };
    });
    return { tick: 0, closed: 0, cells, bots };
  }

  // One tick of the rules. Both bots move together in two half steps, so the
  // second cell of a dash comes after the first cell of everyone.
  function advance(match, state, letters) {
    const { width, height } = match.grid;
    const tick = state.tick + 1;
    const cells = state.cells.slice();
    const bots = state.bots.map((bot, i) => ({ ...bot, way: letters[i].toLowerCase(), moved: [], crash: null }));
    const crash = (bot, at, cause) => { bot.crash = { tick, at, cause }; };

    for (let half = 0; half < 2; half += 1) {
      const movers = bots.filter((bot, i) => !bot.crash && (half === 0 || isDash(letters[i])));
      const next = movers.map(({ x, y, way }) => [x + STEP[way][0], y + STEP[way][1]]);
      if (movers.length === 2) {
        const here = movers.map(({ x, y }) => [x, y]);
        const swap = same(next[0], here[1]) && same(next[1], here[0]);
        if (swap || same(next[0], next[1])) {
          movers.forEach((bot, i) => crash(bot, next[i], "head-on"));
          break;
        }
      }
      // Both look at the floor before either of them marks it.
      const found = next.map(([x, y]) => (ringOf(match.grid, x, y) < 0 ? null : cells[y * width + x]));
      movers.forEach((bot, i) => {
        if (found[i] === null) crash(bot, [bot.x, bot.y], "wall");
        else if (found[i] === WALL) crash(bot, next[i], "wall");
        else if (found[i] !== OPEN) crash(bot, next[i], bots[found[i] - TRAIL] === bot ? "own-trail" : "their-trail");
      });
      movers.forEach((bot, i) => {
        if (bot.crash) return;
        [bot.x, bot.y] = next[i];
        bot.moved.push(next[i]);
        cells[bot.y * width + bot.x] = TRAIL + bots.indexOf(bot);
      });
    }

    let { closed } = state;
    if (match.ringCloses.includes(tick)) {
      cells.forEach((_, k) => {
        if (ringOf(match.grid, k % width, Math.floor(k / width)) === closed) cells[k] = WALL;
      });
      bots.forEach((bot) => {
        if (!bot.crash && ringOf(match.grid, bot.x, bot.y) === closed) crash(bot, [bot.x, bot.y], "ring");
      });
      closed += 1;
    }
    return { tick, closed, cells, bots };
  }

  // Flood fill from the head of a bot over every open cell it can still get to.
  function reach({ width }, cells, { x, y }) {
    const seen = new Uint8Array(cells.length);
    const queue = [y * width + x];
    let count = 0;
    const visit = (k) => {
      if (cells[k] !== OPEN || seen[k]) return;
      seen[k] = 1;
      count += 1;
      queue.push(k);
    };
    while (queue.length) {
      const k = queue.pop();
      const column = k % width;
      visit(k - width);
      visit(k + width);
      if (column > 0) visit(k - 1);
      if (column < width - 1) visit(k + 1);
    }
    return { seen, count };
  }

  // Add what the drawing explains: the reach of both bots, and the open cells that
  // nobody can get to any more. `shut` holds who could still reach a cell just
  // before, 1 for the first bot, 2 for the second and 3 when both could.
  function survey(match, state, before) {
    const reaches = state.bots.map((bot) => reach(match.grid, state.cells, bot));
    const shut = before ? before.shut.slice() : new Uint8Array(state.cells.length);
    const lost = [];
    state.cells.forEach((cell, k) => {
      if (cell !== OPEN || shut[k] || reaches[0].seen[k] || reaches[1].seen[k]) return;
      shut[k] = before ? before.reaches[0].seen[k] + 2 * before.reaches[1].seen[k] : 3;
      lost.push(k);
    });
    return { ...state, reaches, shut, plots: [...(before?.plots ?? []), ...plotsOf(match.grid, state.tick, shut, lost)] };
  }

  // Group newly lost cells into connected plots, each with a spot for its number.
  function plotsOf(grid, tick, shut, lost) {
    const { width } = grid;
    const left = new Set(lost);
    const plots = [];
    while (left.size) {
      const [first] = left;
      const cells = [first];
      left.delete(first);
      for (const k of cells) {
        for (const to of [k - width, k + width, k - 1, k + 1]) {
          const beside = Math.abs((to % width) - (k % width)) <= 1;
          if (beside && left.has(to) && shut[to] === shut[k]) {
            left.delete(to);
            cells.push(to);
          }
        }
      }
      plots.push({ tick, owner: shut[first], cells, spot: middleOf(grid, cells) });
    }
    return plots;
  }

  // The place nearest to the centre of a plot where a number covers only its cells. It
  // stays clear of the ring labels, which stand on a diagonal from the lower left corner.
  function middleOf({ width, height }, cells) {
    const places = cells.map((k) => [k % width, Math.floor(k / width)]);
    const mean = [0, 1].map((axis) => places.reduce((sum, place) => sum + place[axis], 0) / places.length);
    const clear = places.filter(([x, y]) => y < height - 5 || Math.abs(x + y - height) > 1);
    const usable = clear.length ? clear : places;
    const inside = new Set(usable.map(([x, y]) => y * width + x));
    let best = null;
    for (const [x, y] of usable) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const k = y * width + x;
        if (![k, k + dx, k + dy * width, k + dx + dy * width].every((cell) => inside.has(cell))) continue;
        const spot = [x + dx / 2, y + dy / 2];
        const away = Math.hypot(spot[0] - mean[0], spot[1] - mean[1]);
        if (!best || away < best.away) best = { spot, away };
      }
    }
    return best.spot;
  }

  const next = (match, state, letters) => survey(match, advance(match, state, letters), state);
  const isOver = (state) => state.bots.some((bot) => bot.crash);
  const recordedMove = (match, i, tick) => match.players[i].moves[tick];

  // The whole recording as one state for every tick, from 0 to the crash.
  function replay(match) {
    const states = [survey(match, begin(match))];
    while (!isOver(states.at(-1)) && states.length <= match.players[0].moves.length) {
      const last = states.at(-1);
      states.push(next(match, last, [0, 1].map((i) => recordedMove(match, i, last.tick))));
    }
    return states;
  }

  // The directions a bot can take from its cell without crashing at once.
  function openWays(match, { cells, bots }, i) {
    return Object.keys(STEP).filter((way) => {
      const [x, y] = [bots[i].x + STEP[way][0], bots[i].y + STEP[way][1]];
      return ringOf(match.grid, x, y) >= 0 && cells[y * match.grid.width + x] === OPEN;
    });
  }

  const squares = (count) => `${count} ${count === 1 ? "square" : "squares"}`;

  // How a drive ended, as a short title and one sentence that explains it.
  function verdict(match, { tick, bots: [you, gpt], reaches: [{ count }] }) {
    const end = match.crash.tick;
    if (!you.crash && !gpt.crash) {
      const left = count ? `you can still reach ${squares(count)}` : "your next move would have been the last";
      return ["You outlasted Claude", `The recording ends at move ${tick} and ${left}.`];
    }
    if (!you.crash) return ["GPT ran into your trail", `It follows its recording, so at move ${tick} it could not turn away.`];
    if (you.crash.cause === "head-on") return ["You and GPT met head on", `Both are out at move ${tick}, so nobody wins.`];
    if (gpt.crash) return ["You and GPT both crashed", `It happened in the same move, ${tick}, so nobody wins.`];
    const title = {
      wall: "You hit a wall",
      ring: "The ring closed on you",
      "own-trail": "You ran into your own trail",
      "their-trail": "You ran into the trail of GPT",
    }[you.crash.cause];
    if (tick === end) return [title, `That was move ${tick}, the same move as Claude.`];
    return [title, `You lasted until move ${tick} and Claude until move ${end}.`];
  }

  const startFrom = (tick) => (tick > LAST_CHANCE ? FRESH_START : tick);

  // The turns waiting for the next ticks. Two may wait, so a quick right and down
  // is not lost. A turn straight back into the own trail is ignored.
  function queueTurn(queue, heading, way) {
    const last = queue.at(-1) ?? heading;
    return way === last || way === BACK[last] || queue.length > 1 ? queue : [...queue, way];
  }

  // Each cell a bot has entered, in order, and where its head was after every tick.
  function trailsOf(states) {
    return states[0].bots.map((bot, i) => {
      const trail = { cells: [[bot.x, bot.y]], ends: [0] };
      states.slice(1).forEach((state) => lengthen(trail, state.bots[i]));
      return trail;
    });
  }

  function lengthen(trail, bot) {
    trail.cells.push(...bot.moved);
    trail.ends.push(trail.cells.length - 1);
  }

  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

  const PACE = 4; // Ticks a second, so the recording takes 27 seconds.
  const DRIVE_PACE = 3.4;
  const TRAIL_WIDTH = 0.42; // In cells, like every size on the floor.
  const HEAD_RADIUS = 0.42;
  const WARNING = 8; // Ticks before a ring closes when its hatching starts to show.
  const ANGLE = { r: 0, d: Math.PI / 2, l: Math.PI, u: -Math.PI / 2 };

  // How far a head still moves towards the cell where it crashes, until it touches.
  function touchOf({ bots }, i) {
    const { x, y, crash } = bots[i];
    const trail = 1 - TRAIL_WIDTH / 2 - HEAD_RADIUS;
    return {
      wall: 0.5 - HEAD_RADIUS,
      ring: 0,
      "own-trail": trail,
      "their-trail": trail,
      "head-on": Math.hypot(x - bots[1 - i].x, y - bots[1 - i].y) / 2 - HEAD_RADIUS,
    }[crash.cause];
  }

  // What a cell shows. The first two bits say who can still reach it.
  const EMPTY = 0;
  const LOST = 3; // Added to the value in `shut` for a cell that nobody can reach.

  // Draws the floor of `view.run` and eases the walls and cells to where they belong.
  function createFloor(Site, match, view, board) {
    const { width: columns, height: rows } = match.grid;
    const size = columns * rows;
    const pillars = new Set(match.walls.map(String));
    const goal = new Uint8Array(size);
    const shows = new Uint8Array(size);
    const level = new Float32Array(size);
    const wait = new Float32Array(size);
    const drawn = { crash: 0, wayOut: 0 }; // How much of each mark is on the floor, from 0 to 1.
    let inset = 0; // How many rings the wall has moved in, with a fraction while one closes.
    let x = [];
    let y = [];
    let cell = 0;
    let hair = 1;
    let band = 1;
    let wide = false;
    let middle;
    let ink;

    // The only path that was still open at that tick, as cells.
    const missed = view.recording.states[LAST_CHANCE].bots[0];
    const wayOut = [[missed.x, missed.y]];
    for (const way of WAY_OUT) wayOut.push(wayOut.at(-1).map((value, axis) => value + STEP[way][axis]));

    function colour() {
      ink = Site.colors("bg", "line", "line-strong", "text", "text-2", "text-3");
      ink.bots = [Site.color("duel-claude"), Site.color("duel-gpt")];
      ink.names = [Site.color("duel-on-claude"), Site.color("duel-on-gpt")];
      ink.mono = Site.fontStack("font-mono");
      ink.sans = Site.fontStack("font");
    }
    colour();
    Site.onTheme(colour);

    function measure({ width, height, dpr }) {
      // Every edge sits on a device pixel, which keeps the lines sharp at any width.
      const snap = (value) => Math.round(value * dpr) / dpr;
      const across = (column) => snap(mix(1, width - 1, column / columns));
      const down = (row) => snap(mix(1, height - 1, row / rows));
      x = Array.from({ length: columns + 1 }, (_, column) => across(column));
      y = Array.from({ length: rows + 1 }, (_, row) => down(row));
      middle = (column, row) => [across(column + 0.5), down(row + 0.5)];
      cell = (width - 2) / columns;
      hair = 1 / dpr;
      band = (2 * Math.max(1, Math.round((cell * TRAIL_WIDTH * dpr) / 2))) / dpr;
      wide = cell > 17;
    }

    // The part of the floor that is open when `rings` have closed.
    function openAt(rings) {
      const whole = Math.floor(rings);
      const between = (list, i, step) => mix(list[i], list[i + step] ?? list[i], rings - whole);
      const [left, top] = [between(x, whole, 1), between(y, whole, 1)];
      return [left, top, between(x, columns - whole, -1) - left, between(y, rows - whole, -1) - top];
    }

    // Decide what every cell should show, a little later the further it is from a head.
    function aim({ bots, cells, reaches: [a, b], shut }) {
      for (let k = 0; k < size; k += 1) {
        const reached = a.seen[k] + 2 * b.seen[k];
        const next = cells[k] === OPEN ? reached || LOST + shut[k] : EMPTY;
        if (goal[k] === next) continue;
        goal[k] = next;
        wait[k] = 0.014 * Math.min(...bots.map((bot) => Math.hypot(bot.x - (k % columns), bot.y - Math.floor(k / columns))));
      }
    }

    // Move everything closer to where it belongs. Returns false once all of it is there.
    function settle(seconds) {
      const state = view.run.states[Math.floor(view.at)];
      const { tick } = state;
      // On a small floor the way out is only clear while it is still open.
      const marks = { crash: isOver(state), wayOut: view.run === view.recording && tick >= LAST_CHANCE && (wide || tick < LAST_CHANCE + 2) };
      let busy = false;
      for (const name of Object.keys(marks)) {
        const value = marks[name] ? Math.min(1, drawn[name] + seconds / 0.9) : 0;
        busy ||= value !== drawn[name];
        drawn[name] = value;
      }
      if (Math.abs(state.closed - inset) < 0.004) inset = state.closed;
      else {
        inset = mix(inset, state.closed, 1 - Math.exp(-11 * seconds));
        busy = true;
      }
      for (let k = 0; k < size; k += 1) {
        if (shows[k] === goal[k] && level[k] === 1) continue;
        busy = true;
        if (wait[k] > 0) wait[k] -= seconds;
        else if (shows[k] === goal[k]) level[k] = Math.min(1, level[k] + seconds / 0.16);
        else {
          level[k] = Math.max(0, level[k] - seconds / 0.09);
          if (!level[k]) shows[k] = goal[k];
        }
      }
      return busy;
    }

    // Put everything where it belongs at once.
    function rest() {
      inset = view.run.states[Math.floor(view.at)].closed;
      shows.set(goal);
      level.fill(1);
      settle(9);
    }

    // The cells a trail covers right now. The last point can lie between two cells.
    function pathOf(i) {
      const now = view.place();
      const tick = Math.floor(now);
      const part = now - tick;
      const { cells, ends } = view.run.trails[i];
      const { states } = view.run;
      const bot = states[tick].bots[i];
      const after = part && states[tick + 1]?.bots[i];
      const points = cells.slice(0, ends[tick] + 1);
      const move = (way, distance) => points.push(points.at(-1).map((value, axis) => value + STEP[way][axis] * distance));
      if (bot.crash) move(bot.way, touchOf(states[tick], i));
      else if (after) {
        let left = part * (after.moved.length + (after.crash ? touchOf(states[tick + 1], i) : 0));
        for (; left > 1; left -= 1) move(after.way, 1);
        move(after.way, left);
      }
      // The head turns within the first third of a tick, the short way round.
      const from = ANGLE[bot.way];
      const swing = ANGLE[after ? after.way : bot.way] - from;
      const angle = from + Math.atan2(Math.sin(swing), Math.cos(swing)) * Math.min(1, part * 3);
      return { points, angle };
    }

    // Lines of one pixel start on a pixel, so they stay sharp on every screen.
    function box(ctx, [left, top, across, down]) {
      ctx.strokeRect(left + 0.5, top + 0.5, across, down);
    }

    function frame(outside, inside) {
      const area = new Path2D();
      area.rect(...outside);
      area.rect(...inside);
      return area;
    }

    // Everything solid is hatched at 45 degrees, as a cut section is on a drawing.
    function hatch(ctx, area, colour, alpha = 1) {
      const [top, bottom] = [y[0], y[rows]];
      ctx.save();
      ctx.clip(area, "evenodd");
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let from = x[0] - (bottom - top); from < x[columns]; from += Math.max(3.5, cell / 4.5)) {
        ctx.moveTo(from, bottom);
        ctx.lineTo(from + bottom - top, top);
      }
      ctx.stroke();
      ctx.restore();
    }

    // A label on the paper colour, so it stays readable on lines and hatching.
    function label(ctx, text, left, centre, colour, font) {
      ctx.font = font;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const { width } = ctx.measureText(text);
      ctx.fillStyle = ink.bg;
      ctx.fillRect(left - 4, centre - 8, width + 8, 16);
      ctx.fillStyle = colour;
      ctx.fillText(text, left, centre + 0.5);
    }

    function paintGrid(ctx) {
      ctx.fillStyle = ink.line;
      for (let i = 1; i < columns; i += 1) ctx.fillRect(x[i], y[0], hair, y[rows] - y[0]);
      for (let i = 1; i < rows; i += 1) ctx.fillRect(x[0], y[i], x[columns] - x[0], hair);
    }

    // A dot for each cell in reach. Cells that a bot shut off are shaded in its colour.
    function paintCells(ctx) {
      const owners = [null, ...ink.bots, ink["text-3"]];
      const radius = Math.max(0.9, cell * 0.066);
      for (let k = 0; k < size; k += 1) {
        if (!shows[k] || !level[k]) continue;
        const [column, row] = [k % columns, Math.floor(k / columns)];
        const lost = shows[k] > LOST;
        ctx.fillStyle = owners[lost ? shows[k] - LOST : shows[k]];
        ctx.globalAlpha = lost ? 0.17 * level[k] : 1;
        ctx.beginPath();
        if (lost) ctx.rect(x[column], y[row], x[column + 1] - x[column], y[row + 1] - y[row]);
        else ctx.arc(...middle(column, row), radius * level[k], 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // How many cells were given up, written once on each plot that is large enough.
    function paintNumbers(ctx, { plots }) {
      ctx.font = `500 ${clamp(cell * 0.42, 11, 14)}px ${ink.mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = ink.text;
      plots.forEach(({ cells, spot }) => {
        const k = Math.floor(spot[1]) * columns + Math.floor(spot[0]);
        if (shows[k] <= LOST || cells.length < (wide ? 4 : 7)) return;
        const [left, top] = middle(...spot);
        ctx.globalAlpha = level[k];
        ctx.fillText(cells.length, left, top + 0.5);
      });
      ctx.globalAlpha = 1;
    }

    function paintPillars(ctx) {
      const area = new Path2D();
      match.walls.forEach(([column, row]) => {
        area.rect(x[column], y[row], x[column + 1] - x[column], y[row + 1] - y[row]);
      });
      ctx.fillStyle = ink.bg;
      ctx.fill(area);
      hatch(ctx, area, ink["text-3"]);
      // Only the outside edges, so pillars that touch become one block.
      ctx.fillStyle = ink["text-2"];
      match.walls.forEach(([column, row]) => {
        const [left, top, right, bottom] = [x[column], y[row], x[column + 1], y[row + 1]];
        if (!pillars.has(`${column},${row - 1}`)) ctx.fillRect(left, top, right - left, 1);
        if (!pillars.has(`${column},${row + 1}`)) ctx.fillRect(left, bottom - 1, right - left, 1);
        if (!pillars.has(`${column - 1},${row}`)) ctx.fillRect(left, top, 1, bottom - top);
        if (!pillars.has(`${column + 1},${row}`)) ctx.fillRect(right - 1, top, 1, bottom - top);
      });
    }

    function paintWalls(ctx, open) {
      const closed = Math.round(inset);
      const coming = match.ringCloses[closed];
      const left = coming - view.place();
      hatch(ctx, frame(openAt(0), open), ink["line-strong"]);
      if (left < WARNING) hatch(ctx, frame(open, openAt(closed + 1)), ink["line-strong"], 0.8 * (1 - left / WARNING));
      ctx.lineWidth = 1;
      ctx.strokeStyle = ink["line-strong"];
      for (let ring = 0; ring < inset; ring += 1) box(ctx, openAt(ring));
      paintPillars(ctx);
      ctx.lineWidth = 1;
      if (coming) {
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = ink["text-3"];
        box(ctx, openAt(closed + 1));
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = ink["text-2"];
      ctx.lineWidth = 2;
      ctx.strokeRect(...open);

      // Each ring line carries the tick when it closes, like the height on a contour.
      if (!wide) return;
      match.ringCloses.slice(0, closed + 1).forEach((tick, ring) => {
        const colour = ink[ring < closed ? "text-2" : "text-3"];
        label(ctx, String(tick), x[ring + 1] + cell * 0.66, y[rows - 1 - ring], colour, `500 11px ${ink.mono}`);
      });
    }

    // A line from a detail down to its label on the last row, `grown` from 0 to 1.
    function callOut(ctx, text, [left, top], grown, side) {
      const foot = middle(0, rows - 1)[1];
      ctx.font = `500 ${wide ? 13 : 11}px ${ink.sans}`;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = ink.text;
      ctx.beginPath();
      ctx.moveTo(left, top);
      ctx.lineTo(left, mix(top, foot, grown));
      ctx.stroke();
      ctx.globalAlpha = grown;
      // A label on the left keeps clear of the number on the outer ring.
      const start = side < 0 ? Math.max(left + 8 - ctx.measureText(text).width, x[1] + cell * 0.66 + 26) : left - 8;
      label(ctx, text, start, foot, ink.text, ctx.font);
      ctx.globalAlpha = 1;
    }

    function paintWayOut(ctx) {
      let left = ease(clamp(drawn.wayOut / 0.7, 0, 1)) * (wayOut.length - 1);
      if (!left) return;
      ctx.beginPath();
      ctx.moveTo(...middle(...wayOut[0]));
      for (let n = 1; left > 0; n += 1, left -= 1) {
        ctx.lineTo(...middle(...wayOut[n].map((value, axis) => mix(wayOut[n - 1][axis], value, Math.min(1, left)))));
      }
      // A wider line in the paper colour first, so no dots show between the dashes.
      ctx.lineJoin = "round";
      ctx.strokeStyle = ink.bg;
      ctx.lineWidth = Math.max(4, cell * 0.2);
      ctx.stroke();
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = wide ? 2 : 1.5;
      ctx.setLineDash(wide ? [5, 4] : [3, 2.5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function paintCallOuts(ctx, { bots }) {
      const grown = (name) => ease(clamp((drawn[name] - 0.6) / 0.4, 0, 1));
      const [first, second] = wayOut.slice(1);
      if (wide && drawn.wayOut > 0.6) {
        callOut(ctx, "The last way out", middle((first[0] + second[0]) / 2, first[1]), grown("wayOut"), -1);
      }
      if (view.run === view.recording && drawn.crash > 0.6) {
        const [left, top, radius] = spotOf(bots[0]);
        callOut(ctx, "Claude hits its own trail", [left, top + radius], grown("crash"), 1);
      }
    }

    function paintTrail(ctx, i, points) {
      const spots = points.map((point) => middle(...point));
      const line = (width, colour, join) => {
        ctx.lineWidth = width;
        ctx.strokeStyle = colour;
        ctx.lineJoin = join;
        ctx.beginPath();
      };
      const dot = (radius, colour) => {
        ctx.beginPath();
        ctx.arc(...spots[0], radius, 0, Math.PI * 2);
        ctx.fillStyle = colour;
        ctx.fill();
      };
      line(band, ink.bots[i], "bevel");
      spots.forEach((spot, n) => ctx[n ? "lineTo" : "moveTo"](...spot));
      ctx.stroke();
      dot(band * 0.78, ink.bots[i]);
      if (!wide) return;
      dot(band * 0.3, ink.bg);

      // A thin cut across every corner, like the mitre of a folded strip.
      line(1, ink.bg, "bevel");
      for (let n = 1; n < points.length - 1; n += 1) {
        const [before, here, after] = [points[n - 1], points[n], points[n + 1]];
        const dx = Math.sign(here[0] - before[0]) - Math.sign(after[0] - here[0]);
        const dy = Math.sign(here[1] - before[1]) - Math.sign(after[1] - here[1]);
        if (!dx || !dy) continue;
        ctx.moveTo(spots[n][0] - (dx * band) / 2, spots[n][1] - (dy * band) / 2);
        ctx.lineTo(spots[n][0] + (dx * band) / 4, spots[n][1] + (dy * band) / 4);
      }
      ctx.stroke();

      // Chevrons where a bot dashed, which is two cells in one tick.
      line(Math.max(1.25, cell * 0.055), ink.bg, "miter");
      const { cells, ends } = view.run.trails[i];
      const half = band / 2;
      for (let tick = 1; tick < ends.length && ends[tick] < points.length; tick += 1) {
        if (ends[tick] - ends[tick - 1] < 2) continue;
        const [from, to] = [cells[ends[tick - 1]], cells[ends[tick]]];
        const [dx, dy] = [Math.sign(to[0] - from[0]), Math.sign(to[1] - from[1])];
        for (const along of [0.95, 1.25, 1.55]) {
          const [tipX, tipY] = middle(from[0] + dx * along, from[1] + dy * along);
          ctx.moveTo(tipX + (dy - dx) * half, tipY + (dx - dy) * half);
          ctx.lineTo(tipX, tipY);
          ctx.lineTo(tipX - (dy + dx) * half, tipY - (dx + dy) * half);
        }
      }
      ctx.stroke();
    }

    // The names are written inside the trails, like street names on a map, on the
    // stretch between the first two dashes of the recording.
    function paintNames(ctx, state) {
      ctx.font = `600 11px ${ink.sans}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      [[6.65, 8], [24.36, 8]].forEach(([column, row], i) => {
        // The head has to be past the name as well, one square further on.
        const first = Math.floor(column) - i;
        const under = [first, first + 1, first + 2].map((at) => state.cells[row * columns + at]);
        if (under.some((value) => value !== TRAIL + i)) return;
        const [left, top] = middle(column, row);
        ctx.fillStyle = ink.names[i];
        ctx.fillText(view.names[i], left, top + 0.5);
      });
    }

    function paintHead(ctx, i, { points, angle }) {
      const radius = Math.max(cell * HEAD_RADIUS, 5.5);
      const rim = wide ? 2 : 1.5;
      const disc = (size) => {
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
      };
      ctx.save();
      ctx.translate(...middle(...points.at(-1)));
      ctx.rotate(angle);
      disc(radius + rim);
      ctx.fillStyle = ink.bg;
      ctx.fill();
      disc(radius - rim / 2);
      ctx.fillStyle = ink.bots[i];
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = rim;
      ctx.fill();
      ctx.stroke();
      arrow(ctx, radius, ink.names[i]);
      ctx.restore();
    }

    function arrow(ctx, size, colour) {
      ctx.beginPath();
      ctx.moveTo(size * 0.52, 0);
      ctx.lineTo(-size * 0.28, size * 0.44);
      ctx.lineTo(-size * 0.28, -size * 0.44);
      ctx.fillStyle = colour;
      ctx.fill();
    }

    // Before a drive starts, an arrow in every cell the visitor can turn to.
    function paintChoices(ctx, { bots: [bot] }) {
      view.ways?.forEach((way) => {
        ctx.save();
        ctx.translate(...middle(bot.x + STEP[way][0], bot.y + STEP[way][1]));
        ctx.rotate(ANGLE[way]);
        arrow(ctx, Math.max(cell * 0.5, 7), ink.text);
        ctx.restore();
      });
    }

    const spotOf = (bot) => [...middle((bot.x + bot.crash.at[0]) / 2, (bot.y + bot.crash.at[1]) / 2), Math.max(cell * 1.12, 15)];

    // A circle around the spot, as on a drawing where a detail needs a second look.
    function paintCrash(ctx, { bots }) {
      bots.filter((bot) => bot.crash && drawn.crash).forEach((bot) => {
        const turn = ease(clamp(drawn.crash / 0.6, 0, 1));
        ctx.strokeStyle = ink.text;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(...spotOf(bot), Math.PI / 2, Math.PI / 2 + Math.PI * 2 * turn);
        ctx.stroke();
      });
    }

    function paint(ctx, { width, height }) {
      const state = view.run.states[Math.floor(view.at)];
      const paths = [0, 1].map(pathOf);
      const open = openAt(inset);
      const within = (area, draw) => {
        ctx.save();
        ctx.clip(area, "evenodd");
        draw();
        ctx.restore();
      };
      const inside = frame(open, [0, 0, 0, 0]);
      const outside = frame([0, 0, width, height], open);
      const trails = () => paths.forEach(({ points }, i) => paintTrail(ctx, i, points));
      ctx.clearRect(0, 0, width, height);
      within(inside, () => paintGrid(ctx));
      paintCells(ctx);
      paintWalls(ctx, open);
      paintNumbers(ctx, state);
      paintWayOut(ctx);
      // A trail under a closed ring is part of the wall now, so it steps back.
      within(outside, () => {
        ctx.globalAlpha = 0.34;
        trails();
      });
      within(inside, trails);
      if (band > 12) paintNames(ctx, state);
      paintChoices(ctx, state);
      paths.forEach((path, i) => paintHead(ctx, i, path));
      paintCrash(ctx, state);
      paintCallOuts(ctx, state);
    }

    const { draw } = Site.stage(board, { paint, resize: measure });
    return { aim, draw, rest, settle };
  }

  // The reach of both bots over time, and the scrubber on the same axis.
  function createChart(Site, match, view, plot, range) {
    const { states } = view.recording;
    const end = states.length - 1;
    const most = states[0].reaches[0].count;
    const BEND = 180; // Both bots share one floor above this, so the scale is squeezed there.
    const KNOB = 10; // Room for the knob of the scrubber at the right end.
    let ink;
    let [left, right] = [0, 0];
    let snap;
    let [top, bend, base, track, foot] = [0, 0, 0, 0, 0];
    let tall = false; // A low box holds the scrubber alone.

    function colour() {
      ink = Site.colors("bg", "line", "line-strong", "text", "text-2", "text-3");
      ink.bots = [Site.color("duel-claude"), Site.color("duel-gpt")];
      ink.mono = Site.fontStack("font-mono");
    }
    colour();
    Site.onTheme(colour);

    function measure({ width, height, dpr }) {
      snap = (value) => Math.round(value * dpr) / dpr;
      left = parseFloat(getComputedStyle(plot).paddingLeft);
      right = width - KNOB - 1;
      [top, bend, base, track, foot] = [8, 34, height - 44, height - 25, height - 3];
      tall = height > 104;
    }

    const across = (tick) => mix(left, right, tick / end);
    const down = (count) => (count > BEND
      ? mix(bend, top, (count - BEND) / (most - BEND))
      : mix(base, bend, count / BEND));
    const tickAt = (place) => clamp((place - left) / (right - left), 0, 1) * end;

    // The line of one bot up to a tick, with a point between two ticks at its end.
    function lineOf(list, i, until) {
      const whole = Math.floor(until);
      const points = list.slice(0, whole + 1).map((state) => [across(state.tick), down(state.reaches[i].count)]);
      if (until > whole && list[whole + 1]) {
        const [from, to] = [list[whole], list[whole + 1]].map((state) => state.reaches[i].count);
        points.push([across(until), down(mix(from, to, until - whole))]);
      }
      return points;
    }

    function trace(ctx, points) {
      ctx.beginPath();
      points.forEach((point, n) => ctx[n ? "lineTo" : "moveTo"](...point));
    }

    function paintTicks(ctx) {
      ctx.font = `400 11px ${ink.mono}`;
      ctx.fillStyle = ink["text-3"];
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "center";
      match.ringCloses.forEach((tick) => ctx.fillText(tick, across(tick), foot));
      ctx.textAlign = "left";
      ctx.fillText(0, left, foot);
      if (right - left < 420) return;
      ctx.textAlign = "right";
      ctx.fillText(end, right, foot);
    }

    function paintScale(ctx) {
      ctx.fillStyle = ink.line;
      [0, 60, 120, BEND].forEach((count) => ctx.fillRect(left, Math.round(down(count)), right - left, 1));
      match.ringCloses.forEach((tick) => ctx.fillRect(Math.round(across(tick)), top, 1, track - top));
      ctx.font = `400 11px ${ink.mono}`;
      ctx.fillStyle = ink["text-3"];
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      [0, BEND, most].forEach((count) => ctx.fillText(count, left - 9, down(count) + 1));

      // The axis is broken where its scale changes.
      const gap = Math.round((top + bend) / 2);
      ctx.fillStyle = ink["line-strong"];
      ctx.fillRect(left, top, 1, gap - top - 3);
      ctx.fillRect(left, gap + 3, 1, base - gap - 3);
      ctx.strokeStyle = ink["text-3"];
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const shift of [-3, 3]) {
        ctx.moveTo(left - 4, gap + shift + 2);
        ctx.lineTo(left + 5, gap + shift - 2);
      }
      ctx.stroke();
    }

    function paintLines(ctx) {
      const lines = [0, 1].map((i) => lineOf(view.run.states, i, view.place()));
      ctx.lineJoin = "round";
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.36;
      [0, 1].forEach((i) => {
        ctx.strokeStyle = ink.bots[i];
        trace(ctx, lineOf(states, i, end));
        ctx.stroke();
      });

      // Shade the gap between the lines in the colour of the bot with more room.
      const gap = new Path2D();
      [...lines[0], ...lines[1].slice().reverse()].forEach((point, n) => gap[n ? "lineTo" : "moveTo"](...point));
      ctx.globalAlpha = 0.26;
      lines.forEach((points, i) => {
        ctx.save();
        trace(ctx, [[left, base], ...points, [points.at(-1)[0], base]]);
        ctx.clip();
        ctx.fillStyle = ink.bots[i];
        ctx.fill(gap, "evenodd");
        ctx.restore();
      });

      ctx.globalAlpha = 1;
      ctx.lineWidth = 2;
      lines.forEach((points, i) => {
        ctx.strokeStyle = ink.bots[i];
        trace(ctx, points);
        ctx.stroke();
      });
      // While both have the same floor there is only one line, and it belongs to nobody.
      const apart = lines[0].findIndex((point, n) => Math.abs(point[1] - lines[1][n][1]) > 2);
      ctx.strokeStyle = ink["text-2"];
      trace(ctx, lines[0].slice(0, apart < 0 ? undefined : apart));
      ctx.stroke();
      return lines.map((points, i) => ({ spot: points.at(-1), colour: apart < 0 ? ink["text-2"] : ink.bots[i] }));
    }

    function paintTrack(ctx, place) {
      ctx.fillStyle = ink["line-strong"];
      ctx.fillRect(left, track - 1, right - left, 2);
      ctx.fillStyle = ink["text-2"];
      ctx.fillRect(left, track - 1, place - left, 2);
      ctx.lineWidth = 1;
      match.ringCloses.forEach((tick) => {
        const middle = Math.round(across(tick)) + 0.5;
        ctx.fillStyle = ink.bg;
        ctx.fillRect(middle - 8, track - 7, 16, 14);
        ctx.strokeStyle = tick <= view.at ? ink.text : ink["text-3"];
        ctx.strokeRect(middle - 6, track - 4.5, 12, 9);
        ctx.strokeRect(middle - 3, track - 1.5, 6, 3);
      });
    }

    function paint(ctx, { width, height }) {
      const place = snap(across(view.place()));
      const disc = (spot, radius, colour, rim) => {
        ctx.beginPath();
        ctx.arc(...spot, radius, 0, Math.PI * 2);
        ctx.fillStyle = colour;
        ctx.strokeStyle = ink.bg;
        ctx.lineWidth = rim;
        ctx.stroke();
        ctx.fill();
      };
      ctx.clearRect(0, 0, width, height);
      if (tall) paintScale(ctx);
      const tips = tall ? paintLines(ctx) : [];
      paintTicks(ctx);
      paintTrack(ctx, place);
      ctx.fillStyle = ink.text;
      if (tall) ctx.fillRect(place, 0, 1, track);
      tips.forEach(({ spot: [, height], colour }) => disc([place + 0.5, height], 4, colour, 4));
      const knob = [place + 0.5, track];
      if (range.matches(":focus-visible")) {
        disc(knob, 10, ink.text, 0);
        disc(knob, 7.5, ink.bg, 0);
        disc(knob, 5, ink.text, 0);
      } else disc(knob, 7, ink.text, 5);
    }

    const { draw } = Site.stage(plot, { paint, resize: measure });
    return { draw, tickAt };
  }

  const ICONS = {
    play: "M7 4.5v15l12-7.5z",
    pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
    again: "M12 5a7 7 0 1 0 6.7 5h-2.1A5 5 0 1 1 12 7v3l5-4-5-4z",
    back: "M6 5h2.5v14H6zM19 5v14l-9-7z",
    on: "M5 5l9 7-9 7zM15.5 5H18v14h-2.5z",
    u: "M12 6l7 10H5z",
    r: "M18 12L8 19V5z",
    d: "M12 18L5 8h14z",
    l: "M6 12l10-7v14z",
  };
  const FACES = { play: "Play", pause: "Pause", again: "Play again" };
  const WAYS = { u: "Up", l: "Left", d: "Down", r: "Right" };
  const KEYS = {
    ArrowUp: "u", ArrowRight: "r", ArrowDown: "d", ArrowLeft: "l", KeyW: "u", KeyD: "r", KeyS: "d", KeyA: "l",
  };

  function icon(name) {
    const holder = document.createElement("span");
    holder.className = "duel-icon";
    holder.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
    return holder;
  }

  function mount(host) {
    const { Site } = window;
    const match = Site.data.duel;
    const el = Site.element;
    const recording = { states: replay(match) };
    recording.trails = trailsOf(recording.states);
    const end = recording.states.length - 1;

    // `run` is what the floor shows, the recording or the visitor's own drive. `at`
    // is the place in ticks and has a fraction while the heads move. `ways` are the
    // directions on offer before a drive starts.
    const view = {
      recording,
      run: recording,
      at: end,
      ways: null,
      names: match.players.map(({ name }) => name),
      place: () => (Site.still() ? Math.floor(view.at) : view.at),
    };
    let plan = []; // Steps that move the match. Each one returns true when it is done.
    let playing = false;
    let target = end; // Where the match rests, or will rest after the current step.
    let drive = null; // Set while the visitor steers.
    let shown = null; // The state that the text describes.
    let untouched = true;

    // ---------- parts ----------
    const button = (kind, text, act, more) => el("button", { type: "button", class: `button ${kind}`, onclick: act, ...more }, text);
    const tool = (name, label, more) => el("button", { type: "button", class: "duel-tool", "aria-label": label, ...more }, icon(name));
    const small = (text) => el("p", { class: "small", text });

    const board = el("div", { class: "duel-board", role: "img" });
    const names = match.players.map(({ id, model }) => el("dt", { "data-bot": id, text: model }));
    const counts = match.players.map(() => el("dd"));
    const scores = el("dl", { class: "duel-scores" }, ...names.map((name, i) => el("div", {}, name, counts[i])));

    const play = button("button-dark duel-play", "", togglePlay);
    const back = tool("back", "One move back", { onclick: () => step(-1) });
    const forward = tool("on", "One move forward", { onclick: () => step(1) });
    const clockText = el("p", { class: "duel-clock" });
    const caption = el("p", { class: "duel-caption small", text: "Squares each bot has left" });
    const ringText = small("");
    const bar = el("div", { class: "duel-bar" }, play, back, forward, el("div", {}, clockText, ringText), caption);

    const plot = el("div", { class: "duel-plot", "aria-hidden": "true" });
    const range = el("input", {
      class: "duel-range", type: "range", min: 0, max: end, step: 1, "aria-label": "Move of the match", oninput: () => scrub(Number(range.value)),
    });
    const time = el("div", { class: "duel-time" }, plot, range);

    // The story is plain text in the page. Each line becomes a button to its tick.
    const moments = [...host.querySelectorAll(".duel-moment")].map((row) => {
      const tick = Number(row.dataset.tick);
      const jump = el("button", { type: "button", class: row.className, onclick: () => jumpTo(tick) }, ...row.childNodes);
      row.replaceWith(jump);
      return { tick, jump };
    });

    const accept = button("button-light", "Take Claude's place", enter);
    const invite = el("div", { class: "duel-invite" }, el("p", { class: "heading", text: "Could you last longer?" }), accept);

    const title = el("p", { class: "heading" });
    const news = el("p", { class: "duel-news" });
    // The mouse leaves the keyboard focus on the floor, so the arrow keys go on
    // working. In Safari a press on a button would take it away.
    const keepFocus = (event) => event.preventDefault();
    const pad = Object.entries(WAYS).map(([way, name]) => tool(way, name, {
      "data-way": way,
      onmousedown: keepFocus,
      onpointerdown: () => steer(way),
      onclick: (event) => { if (!event.detail) steer(way); }, // A press from the keyboard.
    }));
    const main = button("button-light", "", press, { onmousedown: keepFocus });
    const steering = el("div", { class: "duel-steer", hidden: true },
      title, news, el("div", { class: "duel-pad" }, ...pad),
      el("div", { class: "duel-choices" }, button("button-dark", "Leave", leave, { onmousedown: keepFocus }), main),
      el("p", { class: "duel-keys small", text: "The arrow keys and W A S D work too. Escape leaves." }),
      el("p", { class: "duel-touch small", text: "A swipe on the floor works too." }));
    const live = el("p", { class: "visually-hidden", "aria-live": "polite" });

    const place = host.querySelector(".duel-floor");
    place.append(board);
    place.before(scores);
    place.after(bar, time);
    host.querySelector(".duel-story").after(steering, invite, live);

    // ---------- drawing ----------
    const floor = createFloor(Site, match, view, board);
    const chart = createChart(Site, match, view, plot, range);

    function reachText({ tick, reaches: [a, b] }) {
      return `Move ${tick} of ${end}. ${drive ? "You have" : "Claude has"} ${squares(a.count)} left and GPT has ${b.count}.`;
    }

    // The text only changes when the match gets to another tick.
    function describe() {
      const face = playing ? "pause" : view.at === end ? "again" : "play";
      if (play.dataset.face !== face) {
        play.dataset.face = face;
        play.replaceChildren(icon(face), FACES[face]);
      }
      const state = view.run.states[Math.floor(view.at)];
      if (state === shown) return;
      shown = state;
      floor.aim(state);
      const { tick, closed, reaches } = state;
      counts.forEach((place, i) => {
        const [number, word] = squares(reaches[i].count).split(" ");
        place.replaceChildren(el("b", { text: number }), ` ${word} left`);
      });
      clockText.textContent = `Move ${tick} of ${end}`;
      const coming = match.ringCloses[closed];
      ringText.textContent = coming ? `The floor gets smaller at move ${coming}` : "The floor stays this small";
      range.value = tick;
      range.setAttribute("aria-valuetext", reachText(state));
      if (!drive) board.setAttribute("aria-label", `The floor. ${reachText(state)}`);
      back.setAttribute("aria-disabled", tick === 0);
      forward.setAttribute("aria-disabled", tick === end);
      const latest = moments.findLast((moment) => moment.tick <= tick);
      moments.forEach((moment) => moment.jump.setAttribute("aria-current", moment === latest));
    }

    const clock = Site.loop(host, (seconds) => {
      if (plan[0]?.(seconds)) plan.shift();
      if (!plan.length) playing = false;
      describe();
      const busy = floor.settle(seconds);
      floor.draw();
      chart.draw();
      return busy || plan.length > 0;
    });

    function go(...steps) {
      plan = steps;
      playing = false;
      clock.start();
    }

    // ---------- watching ----------
    const hold = (left) => (seconds) => (left -= seconds) <= 0;

    const rollTo = (tick) => (seconds) => {
      view.at = Math.min(tick, view.at + seconds * PACE);
      return view.at === tick;
    };

    function glideTo(tick, time) {
      let from = null;
      let spent = 0;
      return (seconds) => {
        from ??= view.at;
        spent = Site.still() ? time : Math.min(time, spent + seconds);
        view.at = spent < time ? mix(from, tick, ease(spent / time)) : tick;
        return spent >= time;
      };
    }

    // The match waits a moment at the tick where one way out is still open.
    function playFrom(tick, ...before) {
      go(...before, ...(tick < LAST_CHANCE ? [rollTo(LAST_CHANCE), hold(1.5)] : []), rollTo(end));
      playing = true;
      target = end;
    }

    function togglePlay() {
      untouched = false;
      if (playing) moveTo(Math.round(view.at), 0.12);
      else if (view.at === end) playFrom(0, glideTo(0, 0.9));
      else playFrom(view.at);
    }

    function moveTo(tick, time) {
      untouched = false;
      target = clamp(tick, 0, end);
      go(glideTo(target, time));
    }

    function step(by) {
      const from = !playing ? target : by > 0 ? Math.floor(view.at) : Math.ceil(view.at);
      moveTo(from + by, 0.16);
      live.textContent = reachText(recording.states[target]);
    }

    function jumpTo(tick) {
      moveTo(tick, clamp(Math.abs(tick - view.at) / 70, 0.25, 0.9));
      live.textContent = reachText(recording.states[tick]);
    }

    function scrub(place) {
      untouched = false;
      view.at = place;
      target = Math.round(place);
      go();
    }

    // Browsers do not agree on how a finger moves a range input, so the chart reads
    // the pointer itself. The input stays for the keyboard and for screen readers.
    const seek = (event) => scrub(chart.tickAt(Site.point(event, plot).x));
    let grip = null;
    plot.addEventListener("pointerdown", (event) => {
      if (drive || event.button) return;
      plot.setPointerCapture(event.pointerId);
      grip = { ...Site.point(event, plot), moves: event.pointerType !== "touch" };
      if (grip.moves) seek(event);
    });
    plot.addEventListener("pointermove", (event) => {
      if (!grip) return;
      // A finger may be on its way up the page, so it has to go sideways first.
      const now = Site.point(event, plot);
      const [dx, dy] = [Math.abs(now.x - grip.x), Math.abs(now.y - grip.y)];
      grip.moves ||= dx > 6 && dx > dy;
      if (grip.moves) seek(event);
    });
    plot.addEventListener("pointerup", (event) => {
      if (!grip) return;
      grip = null;
      seek(event);
      moveTo(target, 0.12);
      range.focus({ preventScroll: true });
    });
    plot.addEventListener("pointercancel", () => { grip = null; });
    ["focus", "blur"].forEach((type) => range.addEventListener(type, chart.draw));

    // ---------- driving ----------
    function enter() {
      untouched = false;
      const asked = Math.floor(view.at);
      drive = { asked, from: startFrom(asked) };
      host.dataset.mode = "drive";
      steering.hidden = false;
      range.disabled = true;
      names[0].textContent = "You";
      view.names[0] = "You";
      board.tabIndex = 0;
      board.setAttribute("role", "application");
      board.setAttribute("aria-label", "The floor. Steer with the arrow keys or W A S D. Escape leaves.");
      prepare(asked > LAST_CHANCE
        ? `After move ${LAST_CHANCE} nothing could save Claude, so you take over at move ${FRESH_START}.`
        : `You take over at move ${asked}.`);

      const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const { top } = board.getBoundingClientRect();
      const { bottom } = steering.getBoundingClientRect();
      if (top < header || bottom > window.innerHeight) board.scrollIntoView({ block: "start" });
    }

    // Go back to the tick where the drive starts and offer the free directions.
    function prepare(where) {
      const ways = openWays(match, recording.states[drive.from], 0);
      Object.assign(drive, { status: "ready", queue: [], ways });
      allow(ways);
      tell("You are driving", `${where} ${Site.still() ? "Each press moves you one square." : "Press a direction to go."}`);
      board.focus({ preventScroll: true });
      shown = null;
      go(glideTo(drive.from, 0.6), () => {
        view.ways = ways;
        return true;
      });
    }

    function allow(ways) {
      pad.forEach((key) => { key.disabled = !ways.includes(key.dataset.way); });
    }

    function tell(heading, text) {
      const { status } = drive;
      title.textContent = heading;
      news.textContent = text;
      main.textContent = { moving: "Pause", paused: "Go on", over: "Try again" }[status];
      main.hidden = status === "ready" || (status === "moving" && Site.still());
    }

    function steer(way) {
      if (!drive || drive.status === "over") return;
      if (drive.status === "ready") {
        // The first press only counts towards a free cell, so nobody crashes by starting.
        if (!drive.ways.includes(way)) return;
        const states = recording.states.slice(0, drive.from + 1);
        view.run = { states, trails: trailsOf(states) };
        view.at = drive.from;
        view.ways = null;
        allow(Object.keys(WAYS));
      }
      const heading = view.run.states.at(-1).bots[0].way;
      drive.queue = queueTurn(drive.queue, heading, way);
      if (!Site.still()) {
        if (drive.status !== "moving") resume();
      } else if (way !== BACK[heading]) {
        // With less motion nothing moves by itself. One press is one cell.
        tickOn();
        view.at = view.run.states.length - 1;
        if (finished()) finish();
        else resume();
      }
    }

    function resume() {
      drive.status = "moving";
      tell("You are driving", `Get past move ${end}. GPT follows its recording and cannot react to you.`);
      go(...(Site.still() ? [] : [driving]));
    }

    function pause() {
      if (drive?.status !== "moving" || Site.still()) return;
      drive.status = "paused";
      tell("Paused", "Press a direction to go on.");
      go();
    }

    // The next tick is worked out when the last one has finished, so a turn counts
    // until then. GPT plays the letter in its recording whatever the visitor does.
    function tickOn() {
      const { states, trails } = view.run;
      const last = states.at(-1);
      const way = drive.queue.shift() ?? last.bots[0].way;
      const state = next(match, last, [way, recordedMove(match, 1, last.tick)]);
      states.push(state);
      trails.forEach((trail, i) => lengthen(trail, state.bots[i]));
    }

    function finished() {
      const last = view.run.states.at(-1);
      return isOver(last) || last.tick === end;
    }

    function driving(seconds) {
      view.at += seconds * DRIVE_PACE;
      while (view.at >= view.run.states.length - 1) {
        if (finished()) {
          finish();
          return true;
        }
        tickOn();
      }
      return false;
    }

    function finish() {
      const { states } = view.run;
      view.at = states.length - 1;
      drive.status = "over";
      allow([]);
      tell(...verdict(match, states.at(-1)));
      live.textContent = `${title.textContent}. ${news.textContent}`;
      clock.start();
    }

    // The main button of the panel, and Space or Enter on the floor.
    function press() {
      if (drive.status === "over") prepare(`You take over at move ${drive.from} again.`);
      else if (drive.status === "moving") pause();
      else if (drive.status === "paused") resume();
      board.focus({ preventScroll: true });
    }

    function leave() {
      view.run = recording;
      view.at = drive.asked;
      view.ways = null;
      target = drive.asked;
      drive = null;
      delete host.dataset.mode;
      steering.hidden = true;
      range.disabled = false;
      names[0].textContent = match.players[0].model;
      view.names[0] = match.players[0].name;
      board.removeAttribute("tabindex");
      board.setAttribute("role", "img");
      accept.focus({ preventScroll: true });
      shown = null;
      go();
    }

    // Keys only steer while the figure has the focus and the visitor drives.
    host.addEventListener("keydown", (event) => {
      if (!drive || event.ctrlKey || event.metaKey || event.altKey) return;
      const way = KEYS[event.code] ?? KEYS[event.key];
      if (event.key === "Escape") leave();
      else if (way && !event.repeat) steer(way);
      else if (event.target === board && (event.key === " " || event.key === "Enter")) press();
      else if (!way) return;
      event.preventDefault();
    });

    // A swipe steers as soon as it is long enough, and one finger can turn many times.
    let swipe = null;
    board.addEventListener("pointerdown", (event) => {
      if (drive) swipe = Site.point(event, board);
    });
    board.addEventListener("pointermove", (event) => {
      if (!drive || !swipe) return;
      const now = Site.point(event, board);
      const [dx, dy] = [now.x - swipe.x, now.y - swipe.y];
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      swipe = now;
      if (Math.abs(dx) > Math.abs(dy)) steer(dx > 0 ? "r" : "l");
      else steer(dy > 0 ? "d" : "u");
    });
    ["pointerup", "pointercancel"].forEach((type) => window.addEventListener(type, () => { swipe = null; }));

    // Leaving the figure in any way pauses the drive, so nobody crashes unseen.
    host.addEventListener("focusout", (event) => { if (!host.contains(event.relatedTarget)) pause(); });
    document.addEventListener("pointerdown", (event) => { if (!host.contains(event.target)) pause(); });
    document.addEventListener("visibilitychange", pause);
    window.addEventListener("blur", pause);

    // ---------- start ----------
    // The finished picture comes first. When it is on screen, the recording goes back
    // to the start and plays once.
    describe();
    floor.rest();
    clock.start();
    document.fonts?.ready.then(() => clock.start());
    new IntersectionObserver((entries) => {
      if (entries.at(-1).intersectionRatio < 0.59) pause();
      else if (untouched && !Site.still()) {
        untouched = false;
        playFrom(0, hold(0.9), glideTo(0, 1));
      }
    }, { threshold: 0.6 }).observe(board);
  }

  if (typeof window !== "undefined") window.Site.figure("duel", mount);
  if (typeof module !== "undefined") {
    module.exports = {
      FRESH_START, LAST_CHANCE, WAY_OUT, advance, begin, isOver, next, openWays, queueTurn, reach, replay, startFrom, trailsOf, verdict,
    };
  }
})();

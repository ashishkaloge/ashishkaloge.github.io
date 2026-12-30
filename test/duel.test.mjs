import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const match = require("../_landing/js/data/duel.js");
const duel = require("../_landing/js/figures/duel.js");
const { LAST_CHANCE, WAY_OUT, advance, begin, isOver, next, openWays, queueTurn, reach, replay, startFrom, trailsOf, verdict } = duel;

const states = replay(match);
const end = states.at(-1);

// How the project recorded the end of this match, with both heads where its own
// engine left them. Each bot had three dashes and used all of them.
const ENDING = {
  tick: 107,
  crash: { player: "claude", at: [9, 12], cause: "own-trail" },
  winner: "gpt",
  heads: [[10, 12], [22, 7]],
  dashes: [3, 3],
};

function endingOf({ players }, last) {
  const out = last.bots.findIndex((bot) => bot.crash);
  const { at, cause } = last.bots[out]?.crash ?? {};
  return {
    tick: last.tick,
    crash: { player: players[out]?.id, at, cause },
    winner: last.bots.every((bot) => bot.crash) ? "nobody" : players[1 - out]?.id,
    heads: last.bots.map(({ x, y }) => [x, y]),
    dashes: players.map(({ moves }) => moves.replace(/[a-z]/g, "").length),
  };
}

// Drives the letters of both players until someone is out or the letters end.
function run(recording) {
  const [first, second] = recording.players.map(({ moves }) => moves);
  let state = begin(recording);
  while (!isOver(state) && state.tick < first.length) state = advance(recording, state, [first[state.tick], second[state.tick]]);
  return state;
}

const withMove = (i, at, letter) => ({
  ...match,
  players: match.players.map((player, n) => (n === i ? { ...player, moves: player.moves.slice(0, at) + letter + player.moves.slice(at + 1) } : player)),
});

// A small floor of its own, for one rule at a time.
function play(moves, starts, { width = 9, height = 7, walls = [], ringCloses = [] } = {}) {
  return run({ grid: { width, height }, walls, ringCloses, players: starts.map((start, i) => ({ start, moves: moves[i] })) });
}

test("the replay ends the way the match was recorded", () => {
  assert.deepEqual(endingOf(match, end), ENDING);
  assert.deepEqual(endingOf(match, run(match)), ENDING);
  assert.deepEqual(match.crash, { tick: ENDING.tick, ...ENDING.crash });
  assert.equal(match.winner, ENDING.winner);
  assert.equal(states.length, ENDING.tick + 1);
  match.players.forEach(({ moves }) => assert.equal(moves.length, ENDING.tick));
});

test("no single move can be changed without changing the end", () => {
  let changed = 0;
  match.players.forEach(({ moves }, i) => {
    [...moves].forEach((move, at) => {
      for (const letter of "udlrUDLR") {
        if (letter === move) continue;
        const other = withMove(i, at, letter);
        assert.notDeepEqual(endingOf(other, run(other)), ENDING, `${match.players[i].id} plays ${letter} at tick ${at + 1}`);
        changed += 1;
      }
    });
  });
  assert.equal(changed, 2 * 107 * 7);
});

test("a capital letter is a dash of two cells in one tick", () => {
  const [bot] = play(["R", "l"], [[1, 1], [7, 5]]).bots;
  assert.deepEqual(bot.moved, [[2, 1], [3, 1]]);
  const dashes = match.players.map(({ moves }) => [...moves].flatMap((letter, at) => (letter === letter.toLowerCase() ? [] : [at + 1])));
  assert.deepEqual(dashes, [[2, 4, 8], [1, 3, 7]]);
  trailsOf(states).forEach(({ cells, ends }) => {
    assert.equal(ends.length, states.length);
    assert.equal(new Set(cells.map(String)).size, cells.length);
  });
});

test("walls, edges and trails stop a bot", () => {
  const far = [7, 5];
  const crashOf = (state, i = 0) => state.bots[i].crash;
  assert.deepEqual(crashOf(play(["u", "l"], [[1, 0], far])), { tick: 1, at: [1, 0], cause: "wall" });
  assert.deepEqual(crashOf(play(["r", "l"], [[1, 1], far], { walls: [[2, 1]] })), { tick: 1, at: [2, 1], cause: "wall" });
  assert.deepEqual(crashOf(play(["rdlu", "llll"], [[1, 1], far])), { tick: 4, at: [1, 1], cause: "own-trail" });
  assert.deepEqual(crashOf(play(["r", "u"], [[1, 1], [2, 1]])), { tick: 1, at: [2, 1], cause: "their-trail" });
  assert.deepEqual(crashOf(play(["R", "l"], [[1, 1], far], { walls: [[2, 1]] })).at, [2, 1], "a dash cannot jump a wall");
});

test("two bots that want the same cell are both out", () => {
  const meet = play(["r", "l"], [[1, 1], [3, 1]]);
  assert.deepEqual(meet.bots.map((bot) => bot.crash.cause), ["head-on", "head-on"]);
  const swap = play(["r", "l"], [[1, 1], [2, 1]]);
  assert.deepEqual(swap.bots.map((bot) => bot.crash.cause), ["head-on", "head-on"]);
});

test("a closing ring takes everyone who is still on it", () => {
  const state = play(["rr", "ll"], [[0, 0], [7, 3]], { ringCloses: [2] });
  assert.deepEqual(state.bots.map((bot) => bot.crash?.cause), ["ring", undefined]);
  assert.equal(state.closed, 1);
  assert.deepEqual(states.filter((now, tick) => tick && now.closed > states[tick - 1].closed).map(({ tick }) => tick), [25, 50, 75, 100]);
});

test("the reach is every open cell a head can still get to", () => {
  const cells = Uint8Array.from([0, 0, 1, 0, 0, 0, 1, 3, 2, 0, 1, 0]);
  assert.equal(reach({ width: 4 }, cells, { x: 0, y: 2 }).count, 5);
  assert.equal(reach({ width: 4 }, cells, { x: 3, y: 1 }).count, 2);
  const counts = (tick) => states[tick].reaches.map(({ count }) => count);
  assert.deepEqual([0, 33, 35, 69, 70, 86, 98, 106, 107].map(counts), [
    [509, 509], [341, 341], [162, 175], [76, 105], [68, 67], [32, 37], [11, 25], [0, 10], [0, 9],
  ]);
});

test("the story next to the floor is what happened", () => {
  const shared = ({ reaches: [a, b] }) => a.seen.some((seen, k) => seen && b.seen[k]);
  assert.ok(states.every((state) => shared(state) === state.tick < 35), "the floor is cut in two at tick 35");
  const lost = (tick, owner) => end.plots.filter((plot) => plot.tick === tick && plot.owner === owner).map(({ cells }) => cells.length);
  assert.deepEqual(lost(70, 2), [37]);
  assert.deepEqual(lost(86, 1), [12]);
  const lead = states.map(({ reaches: [a, b] }) => Math.sign(a.count - b.count));
  assert.ok(lead.slice(51, 70).every((side) => side < 0), "GPT leads until tick 69");
  assert.equal(lead[70], 1);
  assert.equal(lead[85], 1);
  assert.ok(lead.slice(86).every((side) => side < 0), "Claude is behind for good from tick 86");
  assert.deepEqual(openWays(match, states[106], 0), []);
});

// Every path that lasts to the end of the recording, against the recorded GPT.
function waysPast(tick) {
  const found = [];
  const search = (state, path) => {
    if (state.tick === ENDING.tick) found.push(path);
    else {
      for (const way of openWays(match, state, 0)) {
        const after = advance(match, state, [way, match.players[1].moves[state.tick]]);
        if (!after.bots[0].crash) search(after, path + way);
      }
    }
  };
  search(states[tick], "");
  return found;
}

test("one way is left at tick 98 and none after it", () => {
  assert.deepEqual(waysPast(LAST_CHANCE), [WAY_OUT]);
  for (let tick = LAST_CHANCE + 1; tick < ENDING.tick; tick += 1) assert.deepEqual(waysPast(tick), [], `tick ${tick}`);
});

test("a drive starts where it can still be won", () => {
  assert.deepEqual([0, 60, 98, 99, 107].map(startFrom), [0, 60, 98, 75, 75]);
  for (let tick = 0; tick <= LAST_CHANCE; tick += 1) assert.ok(openWays(match, states[tick], 0).length, `tick ${tick}`);
  assert.ok(waysPast(90).length > 1);
});

test("two turns can wait, and a turn into the own trail cannot", () => {
  assert.deepEqual(queueTurn([], "r", "u"), ["u"]);
  assert.deepEqual(queueTurn(["u"], "r", "l"), ["u", "l"]);
  assert.deepEqual(queueTurn(["u", "l"], "r", "d"), ["u", "l"]);
  assert.deepEqual(queueTurn([], "r", "l"), []);
  assert.deepEqual(queueTurn([], "r", "r"), []);
  assert.deepEqual(queueTurn(["u"], "r", "d"), ["u"]);
});

test("every end of a drive has its own sentence", () => {
  const drive = (from, ways) => {
    let state = states[from];
    for (const way of ways) state = next(match, state, [way, match.players[1].moves[state.tick]]);
    return verdict(match, state);
  };
  assert.deepEqual(drive(LAST_CHANCE, WAY_OUT), ["You outlasted Claude", "The recording ends at move 107 and you can still reach 1 square."]);
  assert.deepEqual(drive(106, "l"), ["You ran into your own trail", "That was move 107, the same move as Claude."]);
  assert.deepEqual(drive(75, "ddddd"), ["You hit a wall", "You lasted until move 80 and Claude until move 107."]);

  const ended = (you, gpt) => verdict(match, { tick: 40, bots: [you, gpt].map((cause) => ({ crash: cause && { cause } })), reaches: [{ count: 0 }] });
  assert.equal(ended("ring")[0], "The ring closed on you");
  assert.equal(ended("their-trail")[0], "You ran into the trail of GPT");
  assert.equal(ended("head-on", "head-on")[0], "You and GPT met head on");
  assert.equal(ended("wall", "their-trail")[0], "You and GPT both crashed");
  assert.equal(ended(null, "their-trail")[0], "GPT ran into your trail");
  assert.equal(ended()[1], "The recording ends at move 40 and your next move would have been the last.");
});

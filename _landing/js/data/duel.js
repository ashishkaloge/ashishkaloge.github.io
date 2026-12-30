// One match of Bot Brawl from https://github.com/ashishkaloge/battle-of-intelligence
// Bout 3, match 1 of src/games/brawl/fights/broadcast-launch-2-brawl.json at commit
// 57aeacf82b382b76a85901b973b1f6f559730b95. MIT licence, Copyright (c) 2026 Ashish Kaloge.
//
// The public record keeps both programs and the seed of the floor. These moves are
// what the programs play in the project's own engine, one letter for each tick.
// u r d l is a move of one cell and a capital letter is a dash of two.
(function () {
  "use strict";

  const match = {
    playedAt: "2026-10-28T09:42:30.381Z",
    grid: { width: 31, height: 17 },
    walls: [
      [14, 3], [16, 13], [15, 3], [15, 13], [11, 8], [19, 8], [8, 11], [22, 5],
      [9, 11], [21, 5], [10, 11], [20, 5], [13, 8], [17, 8], [13, 9], [17, 7],
    ],
    players: [
      {
        id: "claude",
        name: "Claude",
        model: "Claude Sonnet 5.5",
        start: [3, 8],
        moves: "rRrRrurRrruruuuurrulllllllllllllllllddrrrrrrrrrrrrdddlllllllllluuldddddrrrrrrrrrrddddlllullllluurrrrrrrddll",
      },
      {
        id: "gpt",
        name: "GPT",
        model: "GPT-6.1 Terra",
        start: [27, 8],
        moves: "LlLlldLlllldrrdrrdddllllllllllllldrrrrrrrrrrrrrrurrrrrrruuuurdddruuuuuuluulllurrrulllllllllddrdrrrrrrrdllll",
      },
    ],
    ringCloses: [25, 50, 75, 100],
    crash: { tick: 107, player: "claude", at: [9, 12], cause: "own-trail" },
    winner: "gpt",
  };

  if (typeof window !== "undefined") window.Site.data.duel = match;
  if (typeof module !== "undefined") module.exports = match;
})();

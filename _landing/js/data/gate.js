// Where things are in the pictures of the dam, in pixels of each picture. The water
// needs `lip` seconds from the gate to the end of the chute and `pool` seconds to the
// pool. The two loops of running water repeat after `loop` seconds. Written with the
// pictures by export_gate.py.
(function () {
  "use strict";

  window.Site.data.gate = {
    frames: [4, 4],
    flow: [4, 3],
    small: [6, 4],
    loop: 1.2,
    lip: 1.98,
    pool: 4.15,
    drop: 1.46,
    fall: [32.6, 9.3, 0.9, 137.3],
    range: [10, 400, 4.6],
    views: {
      wide: {
        size: [3600, 1345],
        gate: [2164, 633, 340, 336],
        water: [2168, 833, 792, 512],
        pipe: [1808, 1055, 176, 232],
        marks: { gate: [2335, 784], red: [2237, 719], green: [2237, 740], pool: [2604, 1267], pipe: [1817, 1084], landing: [1865, 1244] },
      },
      tall: {
        size: [1160, 1580],
        gate: [500, 868, 340, 336],
        water: [504, 1068, 792, 512],
        pipe: [144, 1290, 176, 232],
        marks: { gate: [671, 1019], red: [573, 954], green: [573, 975], pool: [940, 1502], pipe: [153, 1319], landing: [201, 1479] },
      },
    },
  };
})();

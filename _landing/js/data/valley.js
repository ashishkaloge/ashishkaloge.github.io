// Where things are in the pictures of the valley. Lengths are metres, and `plane`
// turns a point on the side of the track into a pixel. Written with the pictures.
(function () {
  "use strict";

  window.Site.data.valley = {
    length: 192.1,
    at: 96,
    train: { box: [1020, 877, 1134, 60] },
    views: {
      wide: {
        size: [2880, 1440],
        focus: [1, 1],
        plane: [7.118163, 0.031066, 1633.58, 0.671463, -6.148561, 1544.37, 0.000822, 1.9e-05, 1.0],
        front: [0, 867, 2880, 106],
        marks: { canal: [787, 1255], dam: [1196, 1009], town: [1676, 1133], tunnel: [2523, 836], arch: [2096, 1156] },
      },
      tall: {
        size: [1080, 1800],
        focus: [0.5, 1],
        plane: [4.766448, 0.012672, 663.74, 1.004013, -4.481701, 1753.22, 0.000822, 1.9e-05, 1.0],
        front: [0, 1255, 1080, 84],
        marks: { canal: [45, 1542], dam: [344, 1362], town: [694, 1453], arch: [1002, 1469] },
      },
    },
  };
})();

// The cameras of the two pictures of the lake. `camera` turns metres into pixels,
// `ray` turns a pixel into a direction, and `ramp` is the way of the float. The
// float was drawn at `home`, in the box `boat`, and its mirror image in `image`.
// The six letters lie in the box `name` (left, top, right, bottom).
// The trees and the jetty in front of the lake lie in the box `front`. `moon` is
// the direction of the moon, and every lamp has a place and a strength. The place
// of the `lantern` counts from the float that carries it.
(function () {
  "use strict";

  const lake = {
    views: {
      wide: {
        size: [2880, 1440],
        focus: [0.5, 1],
        camera: [2687.077, 1248.568, -484.2876, 1568819, 0, -300.4398, -2765.595, 1216316, 0, 0.9323238, -0.3616246, 1171.46],
        ray: [0.0003721517, -1.569476e-19, -0.4983855, -0, -0.0001345792, 1.029221, -0, -0.0003469658, -0.1118092],
        eye: [0, -1042, 553],
        ramp: [[556, 100], [489, -28]],
        home: [522.5, 36, 23],
        name: [290, 838, 2332, 1188],
        boat: [2432, 905, 167, 75],
        image: [2428, 929, 166, 75],
        front: [0, 1248, 2880, 192],
        moon: [-0.3193033, 0.8772786, 0.3583679],
        lamps: [554.2288, 113.0043, 42.5, 119, 588.5035, 123.4528, 42.17, 59.5, 610.4965, 120.4528, 42.17, 59.5, 606, 128.2, 38.75, 17.12, -267.1966, -303.8503, 37.9, 39.23333, -257.1846, -272.9801, 37.9, 39.23333, -235.7321, -235.8456, 37.9, 39.23333, -249.4297, -231.4031, 37.9, 39.23333],
        lantern: [16.71412, 5.378499, 11.3, 77],
      },
      tall: {
        size: [1080, 1700],
        focus: [0.5, 1],
        camera: [2616.031, 480.2848, -246.8329, 634623.8, 0, -408.0263, -2731.592, 1590151, 0, 0.8894164, -0.4570979, 1233.363],
        ray: [0.0003822585, 4.678989e-20, -0.2064196, -0, -0.0001747296, 1.044174, -0, -0.0003399869, -0.1559715],
        eye: [12, -1010, 733],
        ramp: [[210, -64], [157, -206]],
        home: [183.5, -135, 23],
        name: [38, 1042, 896, 1606],
        boat: [868, 1379, 162, 91],
        image: [866, 1401, 161, 91],
        front: [106, 1611, 77, 89],
        moon: [-0.127141, 0.9046549, 0.4067366],
        lamps: [206.6213, -51.31794, 42.5, 119, 243.5035, -38.54723, 42.17, 59.5, 265.4965, -41.54723, 42.17, 59.5, 261, -33.8, 38.75, 17.12, -150.0198, -331.8109, 37.9, 39.23333, -143.3905, -301.1502, 37.9, 39.23333, -125.9905, -263.0255, 37.9, 39.23333, -140.0653, -259.9823, 37.9, 39.23333],
        lantern: [16.71412, 5.378499, 11.3, 77],
      },
    },
  };
  if (typeof module !== "undefined") module.exports = lake;
  if (typeof window !== "undefined") window.Site.data.lake = lake;
})();

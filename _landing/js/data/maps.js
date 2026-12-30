// Ten city posters made with Map Design, https://github.com/ashishkaloge/map-design
//
// spec     the one line the poster was made from
// lat, lon the centre of the poster, as printed on it
// streets  the street segments the tool drew on that poster
// tiles    true when the streets came from OpenMapTiles vector tiles, which
//          ask for their own credit next to the one for OpenStreetMap
//
// Map data © OpenStreetMap contributors, https://www.openstreetmap.org/copyright
(function () {
  "use strict";

  // The paper, the ink and the marker colour of each theme in the tool.
  const themes = {
    noir: { paper: "#0d0d0d", ink: "#f4f4f2", mark: "#ff5a4e" },
    paper: { paper: "#f3eee4", ink: "#1f1d1a", mark: "#c2412d" },
    blueprint: { paper: "#1b3a62", ink: "#eef5ff", mark: "#ffd166" },
    sumi: { paper: "#f2ecdf", ink: "#1a1a1a", mark: "#b7282e" },
    terracotta: { paper: "#efe2d2", ink: "#6a2c14", mark: "#1d5c63" },
    azulejo: { paper: "#f8f7f3", ink: "#1c4a9c", mark: "#e39b2d" },
    neon: { paper: "#110a1e", ink: "#ffffff", mark: "#ffe14d" },
  };

  const posters = [
    {
      id: "paris", city: "Paris", country: "France", lat: 48.8686, lon: 2.3314, streets: 22596,
      spec: { kind: "poster", place: "Paris", country: "FRA", theme: "noir", radiusKm: 5 },
    },
    {
      id: "barcelona", city: "Barcelona", country: "Spain", lat: 41.3852, lon: 2.1814, streets: 11335,
      spec: { kind: "poster", place: "Barcelona", country: "ESP", theme: "blueprint", radiusKm: 4 },
    },
    {
      id: "amsterdam", city: "Amsterdam", country: "Netherlands", lat: 52.3731, lon: 4.8926, streets: 9936,
      spec: { kind: "poster", center: [4.8926, 52.3731], title: "Amsterdam", subtitle: "Grachtengordel", theme: "paper", radiusKm: 3 },
    },
    {
      id: "istanbul", city: "Istanbul", country: "Türkiye", lat: 41.02, lon: 28.99, streets: 15494,
      spec: { kind: "poster", center: [28.99, 41.02], title: "İstanbul", subtitle: "HALİÇ · BOĞAZİÇİ", theme: "terracotta", radiusKm: 5 },
    },
    {
      id: "mumbai", city: "Mumbai", country: "India", lat: 19.0189, lon: 72.855, streets: 16529, tiles: true,
      spec: { kind: "poster", place: "Mumbai", country: "IND", theme: "neon", radiusKm: 6 },
    },
    {
      id: "tokyo", city: "Tokyo", country: "Japan", lat: 35.687, lon: 139.7495, streets: 13348, tiles: true,
      spec: { kind: "poster", place: "Tokyo", country: "JPN", theme: "sumi", radiusKm: 4 },
    },
    {
      id: "san-francisco", city: "San Francisco", country: "United States", lat: 37.7692, lon: -122.4172, streets: 9541, tiles: true,
      spec: { kind: "poster", place: "San Francisco", country: "USA", theme: "noir", radiusKm: 5 },
    },
    {
      id: "lisbon", city: "Lisbon", country: "Portugal", lat: 38.7247, lon: -9.1468, streets: 9661, tiles: true,
      spec: { kind: "poster", place: "Lisbon", country: "PRT", theme: "azulejo", radiusKm: 4 },
    },
    {
      id: "manhattan", city: "Manhattan", country: "New York", lat: 40.758, lon: -73.9855, streets: 9171, tiles: true,
      spec: { kind: "poster", center: [-73.9855, 40.758], title: "Manhattan", subtitle: "New York", theme: "blueprint", radiusKm: 4 },
    },
    {
      id: "venice", city: "Venice", country: "Italy", lat: 45.4387, lon: 12.335, streets: 6497, tiles: true,
      spec: { kind: "poster", place: "Venice", country: "ITA", theme: "terracotta", radiusKm: 2.2 },
    },
  ];

  const maps = { posters, themes };

  if (typeof window !== "undefined") window.Site.data.maps = maps;
  if (typeof module !== "undefined") module.exports = maps;
})();

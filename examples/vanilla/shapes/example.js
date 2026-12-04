// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// This example showcases drawing shapes in downtown Austin, TX: football and guitar Polygons
// with holes (the seam and laces, and the sound hole), a bat Polygon, a Rectangle, a
// semi-transparent putting green Polygon with custom fill and stroke and a hole for the
// cup, a flag, and PinElement markers with different styles.
//
// This is meant to be showcased as the client logic that is able to remain untouched
// and retain the same functionality when using the Amazon Location Migration SDK.
//
// This example was adapted from https://developers.google.com/maps/documentation/javascript/examples/polygon-hole
// and https://developers.google.com/maps/documentation/javascript/examples/rectangle-simple

const austinCoords = { lat: 30.2672, lng: -97.7431 }; // Austin, TX :)

// Center of the football, over the stadium on the east side of campus
const footballCenter = { lat: 30.2837, lng: -97.7326 };

// The football is about 1.6 km long and tilted so it doesn't read as a plain ellipse
const footballHalfLengthKm = 0.8;
const footballHalfWidthKm = 0.42;
const footballTiltDegrees = 20;

// Outline of the football as [x, y] offsets in kilometers from footballCenter (x is east,
// y is north), before tilting. Squaring the sine gives the pointed tips of a football.
// The outline winds counterclockwise.
function footballOutline() {
  const points = [];
  for (let i = 0; i < 32; i++) {
    const t = (i / 32) * 2 * Math.PI;
    const s = Math.sin(t);
    points.push([footballHalfLengthKm * Math.cos(t), footballHalfWidthKm * s * Math.abs(s)]);
  }
  return points;
}

// The seam with four laces crossing it, as one hole. It winds clockwise, the opposite
// direction to the outline, which is how holes are drawn in a Google Maps polygon.
function footballLaces() {
  const seamHalfLength = 0.42;
  const seamHalfThickness = 0.025;
  const laceHalfWidth = 0.025;
  const laceHalfLength = 0.12;
  const laceCenters = [-0.24, -0.08, 0.08, 0.24];

  // Walk along the top of the seam from left to right, going up and around each lace
  const points = [[-seamHalfLength, seamHalfThickness]];
  for (const x of laceCenters) {
    points.push([x - laceHalfWidth, seamHalfThickness]);
    points.push([x - laceHalfWidth, laceHalfLength]);
    points.push([x + laceHalfWidth, laceHalfLength]);
    points.push([x + laceHalfWidth, seamHalfThickness]);
  }
  points.push([seamHalfLength, seamHalfThickness]);

  // Then back along the bottom from right to left, going down and around each lace
  points.push([seamHalfLength, -seamHalfThickness]);
  for (const x of [...laceCenters].reverse()) {
    points.push([x + laceHalfWidth, -seamHalfThickness]);
    points.push([x + laceHalfWidth, -laceHalfLength]);
    points.push([x - laceHalfWidth, -laceHalfLength]);
    points.push([x - laceHalfWidth, -seamHalfThickness]);
  }
  points.push([-seamHalfLength, -seamHalfThickness]);
  return points;
}

// Center of the guitar, over the live music venues around Red River and 6th Street
const guitarCenter = { lat: 30.2672, lng: -97.7362 };
const guitarTiltDegrees = -35;

// Returns points on a circle of [x, y] kilometer offsets, from startDegrees to endDegrees
function arc(centerX, centerY, radiusKm, startDegrees, endDegrees, count) {
  const points = [];
  for (let i = 0; i <= count; i++) {
    const angle = ((startDegrees + ((endDegrees - startDegrees) * i) / count) * Math.PI) / 180;
    points.push([centerX + radiusKm * Math.cos(angle), centerY + radiusKm * Math.sin(angle)]);
  }
  return points;
}

// Outline of an acoustic guitar, about 1 km long, as [x, y] kilometer offsets from guitarCenter.
// The body is two overlapping circles (lower and upper bout) with a neck and headstock on top.
// It winds counterclockwise, starting at the bottom of the body.
function guitarOutline() {
  return [
    ...arc(0, -0.18, 0.17, -90, 45, 10), // right side of the lower bout
    ...arc(0, 0.04, 0.12, -35, 76, 6), // right side of the upper bout
    [0.03, 0.5], // right side of the neck
    [0.05, 0.5],
    [0.05, 0.62], // headstock
    [-0.05, 0.62],
    [-0.05, 0.5],
    [-0.03, 0.5], // left side of the neck
    ...arc(0, 0.04, 0.12, 104, 215, 6), // left side of the upper bout
    ...arc(0, -0.18, 0.17, 135, 265, 10), // left side of the lower bout
  ];
}

// The sound hole. It winds clockwise, the opposite direction to the outline, so it's a hole.
function guitarSoundHole() {
  return arc(0, -0.08, 0.05, 360, 24, 14);
}

// Center of the bat, over the Congress Avenue Bridge, home to a large urban bat colony
const batCenter = { lat: 30.2615, lng: -97.7451 };

// Outline of a bat with its wings spread, about 0.9 km across, as [x, y] kilometer offsets
// from batCenter. The right half is listed from the head to the tail, then mirrored for the
// left half.
function batOutline() {
  const rightHalf = [
    [0.0, 0.07], // top of the head, between the ears
    [0.03, 0.07],
    [0.05, 0.13], // right ear tip
    [0.06, 0.04], // right shoulder
    [0.16, 0.1],
    [0.3, 0.14],
    [0.45, 0.1], // right wing tip
    [0.4, 0.02],
    [0.34, -0.05],
    [0.27, 0.0],
    [0.2, -0.07],
    [0.13, -0.02],
    [0.06, -0.08],
    [0.0, -0.12], // tail
  ];
  const leftHalf = rightHalf
    .slice(1, -1)
    .reverse()
    .map(([x, y]) => [-x, y]);
  return [...rightHalf, ...leftHalf];
}

// Tilts [x, y] kilometer offsets around a center and converts them into LatLngLiterals
function toLatLngs(center, offsets, tiltDegrees = 0) {
  const kmPerDegreeLat = 110.574;
  const kmPerDegreeLng = 111.32 * Math.cos((center.lat * Math.PI) / 180);
  const angle = (tiltDegrees * Math.PI) / 180;
  return offsets.map(([x, y]) => {
    const tiltedX = x * Math.cos(angle) - y * Math.sin(angle);
    const tiltedY = x * Math.sin(angle) + y * Math.cos(angle);
    return {
      lat: center.lat + tiltedY / kmPerDegreeLat,
      lng: center.lng + tiltedX / kmPerDegreeLng,
    };
  });
}

// Center of the putting green, over Lions Municipal Golf Course in Tarrytown
const greenCenter = { lat: 30.2915, lng: -97.7743 };

// Position of the cup on the green, as [x, y] kilometer offsets from greenCenter
const cup = [0.08, -0.05];

// Outline of a putting green, about 0.6 km across, as [x, y] kilometer offsets from
// greenCenter. Varying the radius gives it an irregular, natural shape. It winds
// counterclockwise.
function greenOutline() {
  const points = [];
  for (let i = 0; i < 28; i++) {
    const t = (i / 28) * 2 * Math.PI;
    const radius = 0.3 * (1 + 0.15 * Math.cos(2 * t) + 0.08 * Math.sin(3 * t));
    points.push([radius * Math.cos(t), 0.8 * radius * Math.sin(t)]);
  }
  return points;
}

// The cup. It winds clockwise, the opposite direction to the outline, so it's a hole.
function greenCup() {
  return arc(cup[0], cup[1], 0.03, 360, 24, 14);
}

// The flagstick, a thin pole standing in the cup
const flagTop = cup[1] + 0.45;
const flagstick = [
  [cup[0] + 0.006, cup[1]],
  [cup[0] + 0.006, flagTop],
  [cup[0] - 0.006, flagTop],
  [cup[0] - 0.006, cup[1]],
];

// The pennant at the top of the flagstick
const pennant = [
  [cup[0] + 0.006, flagTop - 0.12],
  [cup[0] + 0.2, flagTop - 0.06],
  [cup[0] + 0.006, flagTop],
];

let map;

async function initMap() {
  const { Map, Polygon, Rectangle } = await google.maps.importLibrary("maps");
  const { AdvancedMarkerElement, PinElement } = await google.maps.importLibrary("marker");

  map = new Map(document.getElementById("map"), {
    center: austinCoords,
    zoom: 13,
    mapId: "DEMO_MAP_ID",
  });

  // Football, with the seam and laces passed as an extra path for the hole
  const football = new Polygon({
    paths: [
      toLatLngs(footballCenter, footballOutline(), footballTiltDegrees),
      toLatLngs(footballCenter, footballLaces(), footballTiltDegrees),
    ],
    strokeColor: "#FFFFFF",
    strokeOpacity: 1.0,
    strokeWeight: 3,
    fillColor: "#8B4513",
    fillOpacity: 0.9,
  });
  football.setMap(map);

  // Guitar, with the sound hole passed as an extra path for the hole
  new Polygon({
    paths: [
      toLatLngs(guitarCenter, guitarOutline(), guitarTiltDegrees),
      toLatLngs(guitarCenter, guitarSoundHole(), guitarTiltDegrees),
    ],
    strokeColor: "#4E342E",
    strokeOpacity: 1.0,
    strokeWeight: 2,
    fillColor: "#D2A15D",
    fillOpacity: 0.9,
    map,
  });

  // Rectangle around the Texas Capitol grounds
  const capitolGrounds = new Rectangle({
    bounds: {
      north: 30.2772,
      south: 30.2718,
      east: -97.7383,
      west: -97.7428,
    },
    strokeColor: "#232F3E",
    strokeOpacity: 0.9,
    strokeWeight: 3,
    fillColor: "#FF9900",
    fillOpacity: 0.3,
    map,
  });

  // Semi-transparent putting green with a thick outline, showing fillOpacity and
  // strokeWeight, with the cup passed as an extra path for the hole
  const puttingGreen = new Polygon({
    paths: [toLatLngs(greenCenter, greenOutline()), toLatLngs(greenCenter, greenCup())],
    strokeColor: "#1B5E20",
    strokeOpacity: 0.8,
    strokeWeight: 5,
    fillColor: "#4CAF50",
    fillOpacity: 0.35,
    map,
  });

  // Flagstick and pennant, drawn after the green so they sit on top
  new Polygon({
    paths: toLatLngs(greenCenter, flagstick),
    strokeColor: "#424242",
    strokeOpacity: 1.0,
    strokeWeight: 1,
    fillColor: "#FAFAFA",
    fillOpacity: 1.0,
    map,
  });
  new Polygon({
    paths: toLatLngs(greenCenter, pennant),
    strokeColor: "#B71C1C",
    strokeOpacity: 1.0,
    strokeWeight: 1,
    fillColor: "#E53935",
    fillOpacity: 1.0,
    map,
  });

  // Bat over the Congress Avenue Bridge
  new Polygon({
    paths: toLatLngs(batCenter, batOutline()),
    strokeColor: "#000000",
    strokeOpacity: 1.0,
    strokeWeight: 1,
    fillColor: "#212121",
    fillOpacity: 0.9,
    map,
  });

  // PinElement markers with different styles
  const capitolPin = new PinElement({
    background: "#FF9900",
    borderColor: "#232F3E",
    glyphColor: "#232F3E",
    glyphText: "C",
    scale: 1.4,
  });
  new AdvancedMarkerElement({
    map,
    position: { lat: 30.2747, lng: -97.7404 },
    content: capitolPin,
    title: "Texas Capitol",
  });

  const towerPin = new PinElement({
    background: "#FFFFFF",
    borderColor: "#232F3E",
    glyphColor: "#232F3E",
    glyphText: "T",
    scale: 1.1,
  });
  new AdvancedMarkerElement({
    map,
    position: { lat: 30.2861, lng: -97.7394 },
    content: towerPin,
    title: "Main Building tower",
  });

  const stadiumPin = new PinElement({
    background: "#8B4513",
    borderColor: "#FFFFFF",
    glyphColor: "#FFFFFF",
    glyphText: "S",
    scale: 1.2,
  });
  new AdvancedMarkerElement({
    map,
    position: footballCenter,
    content: stadiumPin,
    title: "Stadium",
  });

  const zilkerPin = new PinElement({
    background: "#2E7D32",
    borderColor: "#1B5E20",
    glyphColor: "#FFFFFF",
    glyphText: "Z",
    scale: 0.9,
  });
  new AdvancedMarkerElement({
    map,
    position: { lat: 30.2669, lng: -97.7729 },
    content: zilkerPin,
    title: "Zilker Park",
  });

  console.log(
    football.getPaths().getLength(),
    capitolGrounds.getBounds().toString(),
    puttingGreen.getPaths().getLength(),
  );
}

initMap();

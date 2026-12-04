// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// This example showcases the RouteMatrix class from the Routes library. It computes the
// driving duration and distance from 3 depots to 4 delivery stops around Austin, TX,
// shows the results in a table, and adds PinElement markers for each location.
//
// This is meant to be showcased as the client logic that is able to remain untouched
// and retain the same functionality when using the Amazon Location Migration SDK.
//
// This example was adapted from https://developers.google.com/maps/documentation/javascript/routes/route-matrix-js-migration
// and https://developers.google.com/maps/documentation/javascript/routes/get-a-route-matrix

const austinCoords = { lat: 30.2672, lng: -97.7431 }; // Austin, TX :)

const depots = [
  { name: "North depot", location: { lat: 30.3622, lng: -97.6955 } },
  { name: "East depot", location: { lat: 30.2621, lng: -97.6923 } },
  { name: "South depot", location: { lat: 30.1866, lng: -97.7706 } },
];

const stops = [
  { name: "Stop 1 (Downtown)", location: { lat: 30.2669, lng: -97.7428 } },
  { name: "Stop 2 (Mueller)", location: { lat: 30.2988, lng: -97.7058 } },
  { name: "Stop 3 (University of Texas)", location: { lat: 30.2849, lng: -97.7341 } },
  { name: "Stop 4 (Domain)", location: { lat: 30.4021, lng: -97.7253 } },
];

let map;

async function initMap() {
  const { Map } = await google.maps.importLibrary("maps");

  map = new Map(document.getElementById("map"), {
    zoom: 11,
    center: austinCoords,
    mapId: "DEMO_MAP_ID",
  });

  await addMarkers();

  // Fit the map to all of the depots and stops, leaving room for the table at the bottom
  const { LatLngBounds } = await google.maps.importLibrary("core");
  const bounds = new LatLngBounds();
  [...depots, ...stops].forEach((place) => bounds.extend(place.location));
  map.fitBounds(bounds, { top: 40, bottom: 260, left: 40, right: 40 });
  await computeMatrix();
}

async function addMarkers() {
  const { AdvancedMarkerElement, PinElement } = await google.maps.importLibrary("marker");

  depots.forEach((depot, index) => {
    const pin = new PinElement({
      background: "#232F3E",
      borderColor: "#FF9900",
      glyphColor: "#FF9900",
      glyphText: `D${index + 1}`,
      scale: 1.2,
    });
    new AdvancedMarkerElement({ map, position: depot.location, content: pin, title: depot.name });
  });

  stops.forEach((stop, index) => {
    const pin = new PinElement({
      background: "#0073BB",
      borderColor: "#FFFFFF",
      glyphColor: "#FFFFFF",
      glyphText: `${index + 1}`,
    });
    new AdvancedMarkerElement({ map, position: stop.location, content: pin, title: stop.name });
  });
}

async function computeMatrix() {
  const { RouteMatrix } = await google.maps.importLibrary("routes");

  // Define the request
  const request = {
    origins: depots.map((depot) => depot.location),
    destinations: stops.map((stop) => stop.location),
    travelMode: "DRIVING",
    fields: ["durationMillis", "distanceMeters", "condition"], // Required: response field mask.
  };

  // Make the request
  const { matrix } = await RouteMatrix.computeRouteMatrix(request);

  // Display the response in a table with a row per depot and a column per stop
  const table = document.getElementById("matrix");
  const headerRow = table.insertRow();
  headerRow.appendChild(document.createElement("th"));
  stops.forEach((stop) => {
    const th = document.createElement("th");
    th.textContent = stop.name;
    headerRow.appendChild(th);
  });

  matrix.rows.forEach((row, originIndex) => {
    const tableRow = table.insertRow();
    const th = document.createElement("th");
    th.textContent = depots[originIndex].name;
    tableRow.appendChild(th);

    row.items.forEach((item) => {
      const cell = tableRow.insertCell();
      if (item.condition === "ROUTE_EXISTS") {
        const minutes = Math.round(item.durationMillis / 60000);
        const miles = (item.distanceMeters / 1609.344).toFixed(1);
        cell.textContent = `${minutes} min, ${miles} mi`;
      } else {
        cell.textContent = "No route";
      }
    });
  });
}

initMap();

// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// This example showcases the Route class from the Routes library. It computes a driving
// route between the selected start, waypoints and end, draws it with Route.createPolylines,
// and adds lettered PinElement markers for each stop.
//
// This is meant to be showcased as the client logic that is able to remain untouched
// and retain the same functionality when using the Amazon Location Migration SDK.
//
// This example was adapted from https://developers.google.com/maps/documentation/javascript/routes/get-a-route

const austinCoords = { lat: 30.268193, lng: -97.7457518 }; // Austin, TX :)

let map;
let mapPolylines = [];
let mapMarkers = [];

async function initMap() {
  const { Map } = await google.maps.importLibrary("maps");

  map = new Map(document.getElementById("map"), {
    zoom: 7,
    center: austinCoords,
    mapId: "DEMO_MAP_ID",
  });

  const onChangeHandler = function () {
    calculateAndDisplayRoute();
  };

  document.getElementById("start").addEventListener("change", onChangeHandler);
  document.getElementById("waypoint1").addEventListener("change", onChangeHandler);
  document.getElementById("waypoint2").addEventListener("change", onChangeHandler);
  document.getElementById("waypoint3").addEventListener("change", onChangeHandler);
  document.getElementById("end").addEventListener("change", onChangeHandler);
}

async function calculateAndDisplayRoute() {
  const { Route } = await google.maps.importLibrary("routes");
  const { AdvancedMarkerElement, PinElement } = await google.maps.importLibrary("marker");

  // Create the intermediates array from the selected waypoints
  const intermediates = [];
  for (let i = 1; i <= 3; i++) {
    const elementValue = document.getElementById("waypoint" + i).value;
    if (elementValue != "-") {
      intermediates.push({ location: elementValue });
    }
  }

  const request = {
    origin: document.getElementById("start").value,
    destination: document.getElementById("end").value,
    intermediates: intermediates,
    travelMode: "DRIVING",
    fields: ["path", "legs", "distanceMeters", "durationMillis", "viewport"], // Request fields needed to draw polylines and markers.
  };

  let routes;
  try {
    ({ routes } = await Route.computeRoutes(request));
  } catch (e) {
    window.alert("Route request failed due to " + e);
    return;
  }

  if (!routes || !routes.length) {
    console.warn("No routes found.");
    return;
  }
  const route = routes[0];

  // Clear the previous route
  mapPolylines.forEach((polyline) => polyline.setMap(null));
  mapMarkers.forEach((marker) => (marker.map = null));
  mapMarkers = [];

  // Use createPolylines to create polylines for the route
  mapPolylines = route.createPolylines({
    polylineOptions: {
      strokeColor: "#0073BB",
      strokeWeight: 6,
      strokeOpacity: 0.8,
    },
  });
  mapPolylines.forEach((polyline) => {
    polyline.setMap(map);
  });

  // Add a lettered pin for the start of each leg, and one for the end of the last leg
  const stops = route.legs.map((leg) => leg.startLocation);
  stops.push(route.legs[route.legs.length - 1].endLocation);
  stops.forEach((location, index) => {
    const pin = new PinElement({
      background: index === 0 ? "#2E7D32" : index === stops.length - 1 ? "#C62828" : "#FF9900",
      borderColor: "#232F3E",
      glyphColor: "#FFFFFF",
      glyphText: String.fromCharCode("A".charCodeAt(0) + index),
    });
    const marker = new AdvancedMarkerElement({
      map,
      position: { lat: location.lat, lng: location.lng },
      content: pin,
      title: `Stop ${String.fromCharCode("A".charCodeAt(0) + index)}`,
    });
    mapMarkers.push(marker);
  });

  console.log(`Route: ${(route.distanceMeters / 1000).toFixed(1)} km, ${Math.round(route.durationMillis / 60000)} min`);

  // Fit the map to the route, leaving room for the panel at the top
  map.fitBounds(route.viewport, { top: 80, bottom: 40, left: 40, right: 40 });
}

initMap().then(calculateAndDisplayRoute);

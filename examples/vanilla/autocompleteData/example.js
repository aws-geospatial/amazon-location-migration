// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// This example showcases the Place Autocomplete Data API. As you type, it fetches
// predictions with AutocompleteSuggestion.fetchAutocompleteSuggestions and lists them.
// Clicking a prediction converts it to a Place, fetches its details, shows them and
// drops a pin. A new session token is created after each selection.
//
// This is meant to be showcased as the client logic that is able to remain untouched
// and retain the same functionality when using the Amazon Location Migration SDK.
//
// This example was adapted from https://developers.google.com/maps/documentation/javascript/examples/place-autocomplete-data-session

const austinCoords = { lat: 30.2672, lng: -97.7431 }; // Austin, TX :)

let map;
let marker;
let sessionToken;
let debounceTimer;

async function initMap() {
  const { Map } = await google.maps.importLibrary("maps");
  const { AutocompleteSessionToken } = await google.maps.importLibrary("places");

  map = new Map(document.getElementById("map"), {
    center: austinCoords,
    zoom: 12,
    mapId: "DEMO_MAP_ID",
  });

  // Create a session token for the first autocomplete session
  sessionToken = new AutocompleteSessionToken();

  const input = document.getElementById("autocomplete-input");
  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => makeAutocompleteRequest(input.value), 300);
  });
}

async function makeAutocompleteRequest(inputText) {
  const { AutocompleteSuggestion } = await google.maps.importLibrary("places");
  const list = document.getElementById("predictions");

  if (!inputText) {
    list.replaceChildren();
    return;
  }

  const request = {
    input: inputText,
    locationBias: austinCoords,
    origin: austinCoords,
    language: "en-US",
    region: "us",
    sessionToken: sessionToken,
  };

  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);

  // Ignore results for text that has since changed
  if (document.getElementById("autocomplete-input").value !== inputText) {
    return;
  }

  list.replaceChildren();
  for (const suggestion of suggestions) {
    const placePrediction = suggestion.placePrediction;
    if (!placePrediction) {
      continue;
    }

    const item = document.createElement("li");
    item.className = "prediction";
    item.textContent = placePrediction.text.toString();
    item.addEventListener("click", () => onPlaceSelected(placePrediction.toPlace()));
    list.appendChild(item);
  }
}

async function onPlaceSelected(place) {
  const { AutocompleteSessionToken } = await google.maps.importLibrary("places");
  const { AdvancedMarkerElement } = await google.maps.importLibrary("marker");

  await place.fetchFields({
    fields: ["displayName", "formattedAddress", "location"],
  });

  // Show the place details
  const details = document.getElementById("place-details");
  details.replaceChildren();
  const name = document.createElement("b");
  name.id = "place-name";
  name.textContent = place.displayName;
  const address = document.createElement("div");
  address.id = "place-address";
  address.textContent = place.formattedAddress;
  details.append(name, address);

  // Drop a pin at the place
  if (marker) {
    marker.map = null;
  }
  marker = new AdvancedMarkerElement({
    map,
    position: place.location,
    title: place.displayName,
  });
  map.setCenter(place.location);
  map.setZoom(15);

  // Clear the predictions and start a new session
  document.getElementById("predictions").replaceChildren();
  document.getElementById("autocomplete-input").value = place.displayName;
  sessionToken = new AutocompleteSessionToken();
}

initMap();

// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// Shared helpers for the newer google.maps.routes APIs (Route.computeRoutes and RouteMatrix.computeRouteMatrix)

import { RouteTravelMode, TrafficUsage } from "@aws-sdk/client-geo-routes";

import { LatLngAltitudeLiteral } from "../common";
import { MigrationPlace, MigrationPlacesService } from "../places";
import { parseOrFindLocation, ParseOrFindLocationResponse } from "./helpers";
import { RoutingPreference, TravelMode, TWO_WHEELER_TRAVEL_MODE } from "./defines";

// google.maps.routes.DirectionalLocationLiteral
export interface DirectionalLocationLiteral extends LatLngAltitudeLiteral {
  heading?: number;
}

// Any location accepted by google.maps.routes requests
export type RouteLocation =
  | string
  | google.maps.LatLng
  | google.maps.LatLngLiteral
  | LatLngAltitudeLiteral
  | DirectionalLocationLiteral
  | google.maps.places.Place
  | MigrationPlace;

// google.maps.routes.Waypoint
export interface RouteWaypoint {
  location: RouteLocation;
  via?: boolean;
  sideOfRoad?: boolean;
  vehicleStopover?: boolean;
}

// google.maps.routes.RouteModifiers
export interface RouteModifiers {
  avoidFerries?: boolean;
  avoidHighways?: boolean;
  avoidIndoor?: boolean;
  avoidTolls?: boolean;
  tollPasses?: Iterable<string>;
  vehicleInfo?: unknown;
}

// Result of resolving a routes location (geocoding it if needed) into a position we can send to Amazon Location
export interface ResolvedRouteWaypoint {
  response: ParseOrFindLocationResponse;
  via: boolean;
  heading?: number;
  // True when the location had to be geocoded (string or Place without a location)
  geocoded: boolean;
}

// place_id and types are needed for the geocodingResults in the computeRoutes response
export const ROUTES_FIND_LOCATION_FIELDS = ["geometry", "place_id", "types", "formatted_address"];

const PLACE_RESOURCE_NAME_PREFIX = "places/";

/**
 * Returns true if the value is a google.maps.routes.Waypoint object (as opposed to a location by itself)
 *
 * @param value - A Waypoint or a location
 */
export function isRouteWaypoint(value): value is RouteWaypoint {
  return (
    value != null &&
    typeof value === "object" &&
    !(value instanceof MigrationPlace) &&
    "location" in value &&
    !("lat" in value) &&
    // A Place object has a location as well, but will also have an id
    !("id" in value)
  );
}

/**
 * Converts a google.maps.routes location (or Waypoint) into the input format that parseOrFindLocation understands, and
 * then resolves it into a position.
 *
 * @param waypointOrLocation - The Waypoint or location from the routes request
 * @param placesService - Places service used to geocode string and Place inputs
 */
export async function resolveRouteWaypoint(
  waypointOrLocation: RouteWaypoint | RouteLocation,
  placesService: MigrationPlacesService,
): Promise<ResolvedRouteWaypoint> {
  let location: RouteLocation;
  let via = false;
  if (isRouteWaypoint(waypointOrLocation)) {
    location = waypointOrLocation.location;
    via = waypointOrLocation.via === true;
  } else {
    location = waypointOrLocation as RouteLocation;
  }

  // Normalize the location into what parseOrFindLocation accepts
  let locationInput;
  let geocoded = false;
  if (typeof location === "string") {
    geocoded = true;
    // A Place resource name ("places/<placeId>") is a place ID lookup instead of a text query
    locationInput = location.startsWith(PLACE_RESOURCE_NAME_PREFIX)
      ? { placeId: location.substring(PLACE_RESOURCE_NAME_PREFIX.length) }
      : location;
  } else if (location instanceof MigrationPlace || (location && "id" in location)) {
    const place = location as MigrationPlace;
    if (place.location) {
      locationInput = place.location;
    } else {
      geocoded = true;
      locationInput = { placeId: place.id };
    }
  } else {
    locationInput = location;
  }

  let response: ParseOrFindLocationResponse;
  try {
    response = (await parseOrFindLocation(
      locationInput,
      placesService,
      ROUTES_FIND_LOCATION_FIELDS,
    )) as ParseOrFindLocationResponse;
  } catch {
    throw new Error(`Unable to find a location for ${JSON.stringify(location)}`);
  }

  const heading = (location as DirectionalLocationLiteral)?.heading;
  return {
    response,
    via,
    heading: typeof heading === "number" ? heading : undefined,
    geocoded,
  };
}

/**
 * Maps a Google travel mode to the corresponding Amazon Location travel mode. Throws for travel modes that Amazon
 * Location doesn't support, so the caller doesn't silently get a route for a different mode.
 *
 * @param travelMode - Google travel mode (defaults to DRIVING like Google)
 * @param allowTransit - Whether TRANSIT is supported for this request type
 */
export function convertRoutesTravelMode(
  travelMode: string | undefined,
  allowTransit: boolean,
): RouteTravelMode | undefined {
  switch (travelMode) {
    case undefined:
    case null:
    case TravelMode.DRIVING:
      return RouteTravelMode.CAR;
    case TravelMode.WALKING:
      return RouteTravelMode.PEDESTRIAN;
    case TWO_WHEELER_TRAVEL_MODE:
      return RouteTravelMode.SCOOTER;
    case TravelMode.TRANSIT:
      if (allowTransit) {
        return RouteTravelMode.TRANSIT;
      }
      break;
  }

  throw new Error(`TravelMode ${travelMode} is not supported for this request`);
}

/**
 * Returns the Amazon Location traffic usage for a Google routing preference. Google's default when no preference is set
 * is TRAFFIC_UNAWARE, so traffic data is ignored unless one of the traffic aware preferences is requested.
 *
 * @param routingPreference - The Google routing preference
 */
export function convertRoutingPreference(routingPreference: string | undefined): TrafficUsage {
  if (
    routingPreference === RoutingPreference.TRAFFIC_AWARE ||
    routingPreference === RoutingPreference.TRAFFIC_AWARE_OPTIMAL
  ) {
    return TrafficUsage.USE_TRAFFIC_DATA;
  }
  return TrafficUsage.IGNORE_TRAFFIC_DATA;
}

/**
 * Converts google.maps.routes.RouteModifiers into the legacy avoid* request options so that the existing
 * populateAvoidOptions helper can be re-used.
 *
 * @param routeModifiers - The Google route modifiers
 */
export function routeModifiersToAvoidOptions(routeModifiers?: RouteModifiers) {
  return {
    avoidFerries: routeModifiers?.avoidFerries === true,
    avoidHighways: routeModifiers?.avoidHighways === true,
    avoidTolls: routeModifiers?.avoidTolls === true,
  } as google.maps.DirectionsRequest;
}

/**
 * Normalizes the fields parameter, which is required by Google for both computeRoutes and computeRouteMatrix.
 *
 * @param fields - The fields from the request
 */
export function parseRequestFields(fields: Iterable<string> | undefined): Set<string> {
  const fieldSet = new Set<string>(fields ? Array.from(fields) : []);
  if (fieldSet.size === 0) {
    throw new Error("The fields property is required. Specify ['*'] for all fields.");
  }
  return fieldSet;
}

/**
 * Returns whether a property was requested in the fields set. Fields are matched on the top-level property name, so
 * requesting a nested path such as "legs.steps" returns the whole "legs" property.
 *
 * @param fields - The set of requested fields
 * @param property - The top-level property name
 */
export function isFieldRequested(fields: Set<string>, property: string): boolean {
  if (fields.has("*")) {
    return true;
  }
  for (const field of fields) {
    if (field === property || field.split(".")[0] === property) {
      return true;
    }
  }
  return false;
}

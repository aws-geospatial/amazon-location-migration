// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// Migration version of the newer google.maps.routes.RouteMatrix class (RouteMatrix.computeRouteMatrix), which replaces
// the legacy DistanceMatrixService. Backed by the Amazon Location Routes V2 CalculateRouteMatrix API.
// https://developers.google.com/maps/documentation/javascript/reference/route-matrix

import {
  CalculateRouteMatrixCommand,
  CalculateRouteMatrixRequest,
  GeoRoutesClient,
  RouteMatrixEntry,
  RouteMatrixTravelMode,
  RouteTravelMode,
} from "@aws-sdk/client-geo-routes";
import { LngLat } from "maplibre-gl";

import {
  convertAmazonErrorToGoogle,
  createBoundsFromPositions,
  MapsNetworkErrorEndpoint,
  RPC_ERROR_CODES,
} from "../common";
import { MigrationPlacesService } from "../places";
import { RouteMatrixItemCondition, UnitSystem } from "./defines";
import {
  formatDistanceBasedOnUnitSystem,
  formatSecondsAsGoogleDurationText,
  isPointInImperialCountry,
  populateAvoidOptions,
} from "./helpers";
import {
  convertRoutesTravelMode,
  convertRoutingPreference,
  isFieldRequested,
  parseRequestFields,
  resolveRouteWaypoint,
  RouteLocation,
  RouteModifiers,
  RouteWaypoint,
  routeModifiersToAvoidOptions,
} from "./route_helpers";

// google.maps.routes.RouteMatrixOrigin
export interface RouteMatrixOrigin {
  waypoint: RouteLocation | RouteWaypoint;
  routeModifiers?: RouteModifiers;
}

// google.maps.routes.ComputeRouteMatrixRequest
export interface ComputeRouteMatrixRequest {
  origins: Iterable<RouteLocation | RouteWaypoint | RouteMatrixOrigin>;
  destinations: Iterable<RouteLocation | RouteWaypoint>;
  fields: Iterable<string>;
  arrivalTime?: Date;
  departureTime?: Date;
  extraComputations?: Iterable<string>;
  internalUsageAttributionIds?: Iterable<string>;
  language?: string;
  region?: string;
  routingPreference?: string;
  trafficModel?: string;
  transitPreference?: unknown;
  travelMode?: string;
  units?: UnitSystem;
}

// The properties that make up a google.maps.routes.RouteMatrixItem, which are filtered by the request fields
const ROUTE_MATRIX_ITEM_FIELD_PROPERTIES = [
  "condition",
  "distanceMeters",
  "durationMillis",
  "error",
  "localizedValues",
  "staticDurationMillis",
];

const MILLIS_PER_SECOND = 1000;

// Migration version of google.maps.routes.RouteMatrixItemError
export class MigrationRouteMatrixItemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RouteMatrixItemError";
  }
}

// Migration version of google.maps.routes.RouteMatrixItem
export class MigrationRouteMatrixItem {
  condition?: RouteMatrixItemCondition;
  distanceMeters?: number;
  durationMillis?: number;
  error?: MigrationRouteMatrixItemError;
  localizedValues?: { distance?: string; duration?: string; staticDuration?: string };
  staticDurationMillis?: number;

  constructor(properties: Partial<MigrationRouteMatrixItem>) {
    Object.assign(this, properties);
  }
}

// Migration version of google.maps.routes.RouteMatrixRow
export class MigrationRouteMatrixRow {
  items: MigrationRouteMatrixItem[];

  constructor(items: MigrationRouteMatrixItem[]) {
    this.items = items;
  }
}

// Migration version of google.maps.routes.RouteMatrix
// Amazon Location treats origins and destinations outside the routing boundary as errors (OutOfBounds). A bounding
// box drawn exactly through the outermost points rejects them, since they get snapped to a road that can lie just
// outside the box, so the box is padded on each side.
const ROUTING_BOUNDARY_PADDING_DEGREES = 0.01;
function createPaddedRoutingBoundary(positions: LngLat[]): [number, number, number, number] {
  const [west, south, east, north] = createBoundsFromPositions(positions);
  return [
    Math.max(west - ROUTING_BOUNDARY_PADDING_DEGREES, -180),
    Math.max(south - ROUTING_BOUNDARY_PADDING_DEGREES, -90),
    Math.min(east + ROUTING_BOUNDARY_PADDING_DEGREES, 180),
    Math.min(north + ROUTING_BOUNDARY_PADDING_DEGREES, 90),
  ];
}

export class MigrationRouteMatrix {
  // These will be populated by the top level module
  static _client: GeoRoutesClient;
  static _placesService: MigrationPlacesService;

  rows: MigrationRouteMatrixRow[];

  constructor(rows: MigrationRouteMatrixRow[]) {
    this.rows = rows;
  }

  static async computeRouteMatrix(request: ComputeRouteMatrixRequest): Promise<{ matrix: MigrationRouteMatrix }> {
    const fields = parseRequestFields(request?.fields);

    // Amazon Location route matrices don't support transit
    const amazonTravelMode = convertRoutesTravelMode(request.travelMode, false);

    const originInputs = Array.from(request.origins ?? []);
    const destinationInputs = Array.from(request.destinations ?? []);

    // Unwrap any RouteMatrixOrigin objects into their waypoint and route modifiers
    const origins = originInputs.map((origin) => {
      if (origin && typeof origin === "object" && "waypoint" in origin) {
        return { waypoint: origin.waypoint, routeModifiers: origin.routeModifiers };
      }
      return { waypoint: origin as RouteLocation | RouteWaypoint, routeModifiers: undefined };
    });

    const [resolvedOrigins, resolvedDestinations] = await Promise.all([
      Promise.all(origins.map((origin) => resolveRouteWaypoint(origin.waypoint, MigrationRouteMatrix._placesService))),
      Promise.all(
        destinationInputs.map((destination) => resolveRouteWaypoint(destination, MigrationRouteMatrix._placesService)),
      ),
    ]);

    const allPositions = [...resolvedOrigins, ...resolvedDestinations].map(
      (waypoint) => new LngLat(waypoint.response.position[0], waypoint.response.position[1]),
    );

    const input: CalculateRouteMatrixRequest = {
      Origins: resolvedOrigins.map((origin) => ({
        Position: origin.response.position,
        ...(origin.heading !== undefined ? { Options: { Heading: origin.heading } } : {}),
      })),
      Destinations: resolvedDestinations.map((destination) => ({
        Position: destination.response.position,
      })),
      RoutingBoundary: {
        Geometry: {
          BoundingBox: createPaddedRoutingBoundary(allPositions),
        },
        Unbounded: false,
      },
      TravelMode: amazonTravelMode as RouteMatrixTravelMode,
    };

    // Google sets route modifiers per origin, but Amazon Location only supports them for the whole matrix,
    // so the first origin's route modifiers are applied to every origin
    const routeModifiers = origins.find((origin) => origin.routeModifiers)?.routeModifiers;
    if (routeModifiers) {
      const differentModifiers = origins.some(
        (origin) => JSON.stringify(origin.routeModifiers ?? routeModifiers) !== JSON.stringify(routeModifiers),
      );
      if (differentModifiers) {
        console.warn(
          "Different routeModifiers per origin are not supported. The first origin's routeModifiers apply to all origins.",
        );
      }
      populateAvoidOptions(routeModifiersToAvoidOptions(routeModifiers), input);
    }

    if (request.departureTime) {
      input.DepartureTime = request.departureTime.toISOString();
    }

    if (amazonTravelMode === RouteTravelMode.CAR || amazonTravelMode === RouteTravelMode.SCOOTER) {
      input.Traffic = { Usage: convertRoutingPreference(request.routingPreference) };
    }

    const response = await MigrationRouteMatrix._client.send(new CalculateRouteMatrixCommand(input)).catch((error) => {
      throw convertAmazonErrorToGoogle(error, MapsNetworkErrorEndpoint.DISTANCE_MATRIX, RPC_ERROR_CODES);
    });

    // Use the requested units, otherwise infer them from the first origin like Google does
    const unitSystem =
      request.units !== undefined && request.units !== null
        ? request.units
        : resolvedOrigins.length && isPointInImperialCountry(resolvedOrigins[0].response.position)
        ? UnitSystem.IMPERIAL
        : UnitSystem.METRIC;

    const rows = (response.RouteMatrix ?? []).map(
      (row) =>
        new MigrationRouteMatrixRow(row.map((entry) => MigrationRouteMatrix._convertEntry(entry, fields, unitSystem))),
    );

    return { matrix: new MigrationRouteMatrix(rows) };
  }

  static _convertEntry(entry: RouteMatrixEntry, fields: Set<string>, unitSystem: UnitSystem): MigrationRouteMatrixItem {
    let allProperties: Partial<MigrationRouteMatrixItem>;
    if (entry.Error) {
      allProperties = {
        condition: RouteMatrixItemCondition.ROUTE_NOT_FOUND,
        error: new MigrationRouteMatrixItemError(entry.Error),
      };
    } else {
      const durationMillis = entry.Duration * MILLIS_PER_SECOND;
      const durationText = formatSecondsAsGoogleDurationText(entry.Duration);
      allProperties = {
        condition: RouteMatrixItemCondition.ROUTE_EXISTS,
        distanceMeters: entry.Distance,
        durationMillis: durationMillis,
        localizedValues: {
          distance: formatDistanceBasedOnUnitSystem(entry.Distance, unitSystem),
          duration: durationText,
          staticDuration: durationText,
        },
        // Amazon Location only returns a single duration for matrix entries
        staticDurationMillis: durationMillis,
      };
    }

    // Only expose the properties that were requested in the fields. Fields for a matrix item can also be
    // given as a nested path (e.g. "rows.items.distanceMeters"), so match on the last path segment.
    const lastSegmentFields = new Set(Array.from(fields).map((field) => field.split(".").pop()));
    const requestedProperties: Partial<MigrationRouteMatrixItem> = {};
    ROUTE_MATRIX_ITEM_FIELD_PROPERTIES.forEach((property) => {
      if (isFieldRequested(lastSegmentFields, property)) {
        requestedProperties[property] = allProperties[property];
      }
    });

    return new MigrationRouteMatrixItem(requestedProperties);
  }
}

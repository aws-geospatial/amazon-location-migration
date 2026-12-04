// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// Migration version of the newer google.maps.routes.Route class (Route.computeRoutes), which replaces the
// legacy DirectionsService. Backed by the Amazon Location Routes V2 CalculateRoutes (and OptimizeWaypoints) APIs.
// https://developers.google.com/maps/documentation/javascript/reference/route

import {
  CalculateRoutesCommand,
  CalculateRoutesRequest,
  GeoRoutesClient,
  GeometryFormat,
  MeasurementSystem,
  OptimizeWaypointsCommand,
  OptimizeWaypointsRequest,
  Route,
  RouteLeg,
  RouteLegAdditionalFeature,
  RoutePedestrianTravelStep,
  RouteTransitLegDetails,
  RouteTravelMode,
  RouteVehicleTravelStep,
  RouteVehicleTravelStepType,
  TrafficUsage,
  WaypointOptimizationTravelMode,
} from "@aws-sdk/client-geo-routes";

import {
  convertAmazonErrorToGoogle,
  LatLngAltitudeLiteral,
  MapsNetworkErrorEndpoint,
  MigrationLatLngAltitude,
  MigrationLatLngBounds,
  RPC_ERROR_CODES,
} from "../common";
import { MigrationMarker, MigrationPinElement, MigrationPolyline } from "../maps";
import { MigrationPlacesService } from "../places";
import { TravelMode, UnitSystem } from "./defines";
import {
  formatDistanceBasedOnUnitSystem,
  formatSecondsAsGoogleDurationText,
  getManeuver,
  getRouteSummary,
  isPointInImperialCountry,
  populateAvoidOptions,
} from "./helpers";
import {
  convertRoutesTravelMode,
  convertRoutingPreference,
  isFieldRequested,
  parseRequestFields,
  ResolvedRouteWaypoint,
  resolveRouteWaypoint,
  RouteLocation,
  RouteModifiers,
  RouteWaypoint,
  routeModifiersToAvoidOptions,
} from "./route_helpers";

// google.maps.routes.ComputeRoutesRequest
export interface ComputeRoutesRequest {
  origin: RouteLocation | RouteWaypoint;
  destination: RouteLocation | RouteWaypoint;
  fields: Iterable<string>;
  arrivalTime?: Date;
  computeAlternativeRoutes?: boolean;
  departureTime?: Date;
  extraComputations?: Iterable<string>;
  intermediates?: Iterable<RouteWaypoint>;
  internalUsageAttributionIds?: Iterable<string>;
  language?: string;
  optimizeWaypointOrder?: boolean;
  polylineQuality?: string;
  region?: string;
  requestedReferenceRoutes?: Iterable<string>;
  routeModifiers?: RouteModifiers;
  routingPreference?: string;
  trafficModel?: string;
  transitPreference?: unknown;
  travelMode?: string;
  units?: UnitSystem;
}

// google.maps.routes.RoutePolylineOptions
export interface RoutePolylineOptions {
  colorScheme?: string;
  polylineOptions?:
    | google.maps.PolylineOptions
    | ((defaultOptions: google.maps.PolylineOptions, details: RoutePolylineDetails) => google.maps.PolylineOptions);
}

// google.maps.routes.RoutePolylineDetails
export interface RoutePolylineDetails {
  travelMode?: string;
}

// google.maps.routes.WaypointMarkerDetails
export interface WaypointMarkerDetails {
  index: number;
  totalMarkers: number;
  leg?: MigrationRouteLeg;
}

// The properties that make up a google.maps.routes.Route, which are filtered by the request fields
const ROUTE_FIELD_PROPERTIES = [
  "description",
  "distanceMeters",
  "durationMillis",
  "legs",
  "localizedValues",
  "optimizedIntermediateWaypointIndices",
  "path",
  "routeLabels",
  "staticDurationMillis",
  "viewport",
  "warnings",
];

// Default polyline styling for Route.createPolylines
const DEFAULT_ROUTE_POLYLINE_OPTIONS: google.maps.PolylineOptions = {
  strokeColor: "#1A73E8",
  strokeOpacity: 1.0,
  strokeWeight: 6,
};

const MILLIS_PER_SECOND = 1000;

// Migration version of google.maps.routes.DirectionalLocation
export class MigrationDirectionalLocation extends MigrationLatLngAltitude {
  #heading?: number;

  constructor(value: LatLngAltitudeLiteral & { heading?: number }) {
    super(value);
    this.#heading = value?.heading;
  }

  get heading(): number | undefined {
    return this.#heading;
  }

  toJSON() {
    const json: LatLngAltitudeLiteral & { heading?: number } = super.toJSON();
    if (this.#heading !== undefined) {
      json.heading = this.#heading;
    }
    return json;
  }
}

// google.maps.routes.RouteLegStepLocalizedValues
export interface RouteLegStepLocalizedValues {
  distance?: string;
  staticDuration?: string;
}

// google.maps.routes.TransitDetails (subset that Amazon Location can provide)
export interface RouteTransitDetails {
  arrivalStop?: { name?: string; location?: MigrationLatLngAltitude };
  arrivalTime?: Date;
  departureStop?: { name?: string; location?: MigrationLatLngAltitude };
  departureTime?: Date;
  headsign?: string;
  stopCount?: number;
  transitLine?: {
    agencies?: { name?: string; url?: string }[];
    color?: string;
    name?: string;
    shortName?: string;
    textColor?: string;
    vehicle?: { name?: string };
  };
}

// Migration version of google.maps.routes.RouteLegStep
export class MigrationRouteLegStep {
  distanceMeters: number;
  endLocation?: MigrationDirectionalLocation;
  instructions?: string;
  localizedValues?: RouteLegStepLocalizedValues;
  maneuver?: string;
  path: MigrationLatLngAltitude[];
  startLocation?: MigrationDirectionalLocation;
  staticDurationMillis?: number;
  transitDetails?: RouteTransitDetails;
  travelMode?: string;

  constructor(properties: Partial<MigrationRouteLegStep>) {
    Object.assign(this, properties);
  }
}

// google.maps.routes.MultiModalSegment
export interface MultiModalSegment {
  instructions?: string;
  maneuver?: string;
  stepEndIndex: number;
  stepStartIndex: number;
  travelMode?: string;
}

// Migration version of google.maps.routes.RouteLeg
export class MigrationRouteLeg {
  distanceMeters: number;
  durationMillis?: number;
  endLocation?: MigrationDirectionalLocation;
  localizedValues?: { distance?: string; duration?: string; staticDuration?: string };
  path: MigrationLatLngAltitude[];
  speedPaths: [] = [];
  startLocation?: MigrationDirectionalLocation;
  staticDurationMillis?: number;
  steps: MigrationRouteLegStep[];
  stepsOverview?: { multiModalSegments: MultiModalSegment[] };

  constructor(properties: Partial<MigrationRouteLeg>) {
    Object.assign(this, properties);
  }
}

// Migration version of google.maps.routes.Route
export class MigrationRoute {
  // These will be populated by the top level module
  static _client: GeoRoutesClient;
  static _placesService: MigrationPlacesService;

  description?: string;
  distanceMeters?: number;
  durationMillis?: number;
  legs?: MigrationRouteLeg[];
  localizedValues?: { distance?: string; duration?: string; staticDuration?: string };
  optimizedIntermediateWaypointIndices?: number[];
  path?: MigrationLatLngAltitude[];
  routeLabels?: string[];
  staticDurationMillis?: number;
  viewport?: MigrationLatLngBounds;
  warnings?: string[];

  // Kept regardless of the requested fields so that createPolylines/createWaypointAdvancedMarkers can work
  // as long as "path" or "legs" was requested (same requirement as Google)
  #fullPath: MigrationLatLngAltitude[] = [];
  #fullLegs: MigrationRouteLeg[] = [];
  #travelMode: string;
  #hasPathOrLegs = false;
  #hasLegs = false;

  constructor(properties?: Partial<MigrationRoute>) {
    if (properties) {
      Object.assign(this, properties);
    }
  }

  static async computeRoutes(request: ComputeRoutesRequest): Promise<{
    routes?: MigrationRoute[];
    geocodingResults?: GeocodingResults;
  }> {
    const fields = parseRequestFields(request?.fields);
    const travelMode = request.travelMode ?? TravelMode.DRIVING;
    const amazonTravelMode = convertRoutesTravelMode(travelMode, true);
    const isTransit = amazonTravelMode === RouteTravelMode.TRANSIT;
    const intermediates = request.intermediates ? Array.from(request.intermediates) : [];

    if (request.optimizeWaypointOrder && intermediates.some((waypoint) => waypoint?.via)) {
      throw new Error("optimizeWaypointOrder can't be used when any intermediate waypoint is a via waypoint");
    }

    const [origin, destination, ...resolvedIntermediates] = await Promise.all(
      [request.origin, request.destination, ...intermediates].map((waypoint) =>
        resolveRouteWaypoint(waypoint, MigrationRoute._placesService),
      ),
    );

    const input: CalculateRoutesRequest = {
      Origin: origin.response.position,
      Destination: destination.response.position,
      LegGeometryFormat: GeometryFormat.SIMPLE,
      LegAdditionalFeatures: [
        RouteLegAdditionalFeature.SUMMARY,
        // TRAVEL_STEP_INSTRUCTIONS and TYPICAL_DURATION are not supported for transit routes
        ...(isTransit
          ? []
          : [RouteLegAdditionalFeature.TRAVEL_STEP_INSTRUCTIONS, RouteLegAdditionalFeature.TYPICAL_DURATION]),
      ],
      TravelMode: amazonTravelMode,
    };

    if (origin.heading !== undefined) {
      input.OriginOptions = { Heading: origin.heading };
    }
    if (destination.heading !== undefined) {
      input.DestinationOptions = { Heading: destination.heading };
    }

    populateAvoidOptions(routeModifiersToAvoidOptions(request.routeModifiers), input);

    if (request.departureTime) {
      input.DepartureTime = request.departureTime.toISOString();
    }
    if (request.arrivalTime) {
      input.ArrivalTime = request.arrivalTime.toISOString();
    }
    if (request.language) {
      input.Languages = [request.language];
    }

    // Traffic options only apply to vehicle travel modes
    if (amazonTravelMode === RouteTravelMode.CAR || amazonTravelMode === RouteTravelMode.SCOOTER) {
      input.Traffic = { Usage: convertRoutingPreference(request.routingPreference) };
    }

    // Google returns up to 3 routes total, and never returns alternatives when there are intermediate waypoints
    if (request.computeAlternativeRoutes && intermediates.length === 0) {
      input.MaxAlternatives = 2;
    }

    // Use the requested units, otherwise infer them from the origin like Google does
    const unitSystem =
      request.units !== undefined && request.units !== null
        ? request.units
        : isPointInImperialCountry(origin.response.position)
        ? UnitSystem.IMPERIAL
        : UnitSystem.METRIC;
    input.InstructionsMeasurementSystem =
      unitSystem === UnitSystem.IMPERIAL ? MeasurementSystem.IMPERIAL : MeasurementSystem.METRIC;

    // Re-order the intermediate waypoints first if waypoint optimization was requested
    let orderedIntermediates = resolvedIntermediates;
    let optimizedIndices: number[] = [];
    if (request.optimizeWaypointOrder && resolvedIntermediates.length > 0) {
      optimizedIndices = await MigrationRoute._optimizeWaypoints(
        input,
        resolvedIntermediates,
        amazonTravelMode,
        request.departureTime,
      );
      orderedIntermediates = optimizedIndices.map((index) => resolvedIntermediates[index]);
    }

    if (orderedIntermediates.length > 0) {
      input.Waypoints = orderedIntermediates.map((waypoint) => ({
        Position: waypoint.response.position,
        PassThrough: waypoint.via,
        ...(waypoint.heading !== undefined ? { Heading: waypoint.heading } : {}),
      }));
    }

    const response = await MigrationRoute._client.send(new CalculateRoutesCommand(input)).catch((error) => {
      throw convertAmazonErrorToGoogle(error, MapsNetworkErrorEndpoint.DIRECTIONS_ROUTE, RPC_ERROR_CODES);
    });

    // Each non-via waypoint adds a leg to Google's route
    const expectedLegCount = orderedIntermediates.filter((waypoint) => !waypoint.via).length + 1;
    const trafficAware = input.Traffic?.Usage === TrafficUsage.USE_TRAFFIC_DATA;

    const routes = (response.Routes ?? []).map((amazonRoute, routeIndex) =>
      MigrationRoute._convertAmazonRoute(
        amazonRoute,
        routeIndex,
        fields,
        travelMode,
        unitSystem,
        expectedLegCount,
        trafficAware,
        optimizedIndices,
      ),
    );

    const result: { routes?: MigrationRoute[]; geocodingResults?: GeocodingResults } = { routes };
    const geocodingResults = MigrationRoute._buildGeocodingResults(origin, destination, resolvedIntermediates);
    if (geocodingResults) {
      result.geocodingResults = geocodingResults;
    }
    return result;
  }

  // Calls the Amazon Location OptimizeWaypoints API and returns the optimized order of the intermediate waypoints
  // as indices into the original intermediates
  static async _optimizeWaypoints(
    input: CalculateRoutesRequest,
    intermediates: ResolvedRouteWaypoint[],
    travelMode: RouteTravelMode,
    departureTime?: Date,
  ): Promise<number[]> {
    const optimizeInput: OptimizeWaypointsRequest = {
      Origin: input.Origin,
      Destination: input.Destination,
      Waypoints: intermediates.map((waypoint, index) => ({
        Position: waypoint.response.position,
        Id: index.toString(),
      })),
    };
    if (travelMode !== RouteTravelMode.TRANSIT) {
      optimizeInput.TravelMode = travelMode as WaypointOptimizationTravelMode;
    }
    if (input.Avoid) {
      // OptimizeWaypoints doesn't support TollTransponders
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { TollTransponders, ...avoid } = input.Avoid;
      optimizeInput.Avoid = avoid;
    }
    if (departureTime) {
      optimizeInput.DepartureTime = departureTime.toISOString();
    }

    const response = await MigrationRoute._client.send(new OptimizeWaypointsCommand(optimizeInput)).catch((error) => {
      throw convertAmazonErrorToGoogle(error, MapsNetworkErrorEndpoint.DIRECTIONS_ROUTE, RPC_ERROR_CODES);
    });
    return response.OptimizedWaypoints.filter((waypoint) => waypoint.Id !== "Origin" && waypoint.Id !== "Destination")
      .map((waypoint) => parseInt(waypoint.Id))
      .filter((index) => !isNaN(index));
  }

  static _buildGeocodingResults(
    origin: ResolvedRouteWaypoint,
    destination: ResolvedRouteWaypoint,
    intermediates: ResolvedRouteWaypoint[],
  ): GeocodingResults | undefined {
    const toGeocodedWaypoint = (waypoint: ResolvedRouteWaypoint, intermediateIndex?: number) => {
      if (!waypoint.geocoded) {
        return undefined;
      }
      const geocodedWaypoint: GeocodedWaypoint = {
        partialMatch: false,
        placeId: waypoint.response.place_id ?? "",
        types: waypoint.response.types ?? [],
      };
      if (intermediateIndex !== undefined) {
        geocodedWaypoint.intermediateWaypointRequestIndex = intermediateIndex;
      }
      return geocodedWaypoint;
    };

    const results: GeocodingResults = {};
    const originResult = toGeocodedWaypoint(origin);
    if (originResult) {
      results.origin = originResult;
    }
    const destinationResult = toGeocodedWaypoint(destination);
    if (destinationResult) {
      results.destination = destinationResult;
    }
    const intermediateResults = intermediates
      .map((waypoint, index) => toGeocodedWaypoint(waypoint, index))
      .filter((result) => result !== undefined);
    if (intermediateResults.length) {
      results.intermediates = intermediateResults;
    }

    return Object.keys(results).length ? results : undefined;
  }

  static _convertAmazonRoute(
    amazonRoute: Route,
    routeIndex: number,
    fields: Set<string>,
    travelMode: string,
    unitSystem: UnitSystem,
    expectedLegCount: number,
    trafficAware: boolean,
    optimizedIndices: number[],
  ): MigrationRoute {
    const legGroups = groupAmazonLegs(amazonRoute.Legs ?? [], expectedLegCount);
    const legs = legGroups.map((group) => convertAmazonLegGroup(group, travelMode, unitSystem, trafficAware));

    const fullPath: MigrationLatLngAltitude[] = [];
    const viewport = new MigrationLatLngBounds();
    (amazonRoute.Legs ?? []).forEach((leg) => {
      (leg.Geometry?.LineString ?? []).forEach((coord) => {
        fullPath.push(lngLatToLatLngAltitude(coord));
        viewport.extend({ lat: coord[1], lng: coord[0] });
      });
    });

    const legDistance = legs.reduce((total, leg) => total + (leg.distanceMeters ?? 0), 0);
    const legDurationMillis = legs.reduce((total, leg) => total + (leg.durationMillis ?? 0), 0);
    const legStaticDurationMillis = legs.reduce((total, leg) => total + (leg.staticDurationMillis ?? 0), 0);
    const distanceMeters = amazonRoute.Summary?.Distance ?? legDistance;
    const durationMillis =
      amazonRoute.Summary?.Duration !== undefined
        ? amazonRoute.Summary.Duration * MILLIS_PER_SECOND
        : legDurationMillis;
    const staticDurationMillis = trafficAware ? legStaticDurationMillis : durationMillis;

    const allProperties: Partial<MigrationRoute> = {
      description: getRouteSummary(amazonRoute),
      distanceMeters: distanceMeters,
      durationMillis: durationMillis,
      legs: legs,
      localizedValues: {
        distance: formatDistanceBasedOnUnitSystem(distanceMeters, unitSystem),
        duration: formatSecondsAsGoogleDurationText(durationMillis / MILLIS_PER_SECOND),
        staticDuration: formatSecondsAsGoogleDurationText(staticDurationMillis / MILLIS_PER_SECOND),
      },
      optimizedIntermediateWaypointIndices: optimizedIndices,
      path: fullPath,
      routeLabels: [routeIndex === 0 ? "DEFAULT_ROUTE" : "DEFAULT_ROUTE_ALTERNATE"],
      staticDurationMillis: staticDurationMillis,
      viewport: viewport,
      warnings: [],
    };

    // Only expose the properties that were requested in the fields
    const requestedProperties: Partial<MigrationRoute> = {};
    ROUTE_FIELD_PROPERTIES.forEach((property) => {
      if (isFieldRequested(fields, property)) {
        requestedProperties[property] = allProperties[property];
      }
    });

    const route = new MigrationRoute(requestedProperties);
    route.#fullPath = fullPath;
    route.#fullLegs = legs;
    route.#travelMode = travelMode;
    route.#hasLegs = isFieldRequested(fields, "legs");
    route.#hasPathOrLegs = route.#hasLegs || isFieldRequested(fields, "path");
    return route;
  }

  // Creates a single polyline for the overall route. Requires "path" or "legs" in the request fields.
  // Multi-modal (transit) and traffic polylines are not supported, so a single polyline is always returned.
  createPolylines(options?: RoutePolylineOptions): MigrationPolyline[] {
    if (!this.#hasPathOrLegs || this.#fullPath.length === 0) {
      return [];
    }

    const defaultOptions: google.maps.PolylineOptions = {
      ...DEFAULT_ROUTE_POLYLINE_OPTIONS,
      path: this.#fullPath.map((point) => ({ lat: point.lat, lng: point.lng })),
    };

    let polylineOptions = defaultOptions;
    if (typeof options?.polylineOptions === "function") {
      polylineOptions = options.polylineOptions(defaultOptions, { travelMode: this.#travelMode });
    } else if (options?.polylineOptions) {
      polylineOptions = { ...defaultOptions, ...options.polylineOptions };
    }

    return [new MigrationPolyline(polylineOptions)];
  }

  // Creates markers labeled 'A', 'B', 'C', etc. for each waypoint. Intermediate waypoints are only included
  // when "legs" was requested in the fields (same requirement as Google).
  async createWaypointAdvancedMarkers(
    options?:
      | google.maps.marker.AdvancedMarkerElementOptions
      | ((
          defaultOptions: google.maps.marker.AdvancedMarkerElementOptions,
          details: WaypointMarkerDetails,
        ) => google.maps.marker.AdvancedMarkerElementOptions),
  ): Promise<MigrationMarker[]> {
    const markerPoints: { position: google.maps.LatLngLiteral; leg?: MigrationRouteLeg }[] = [];
    if (this.#hasLegs && this.#fullLegs.length > 0) {
      this.#fullLegs.forEach((leg) => {
        markerPoints.push({ position: toLatLngLiteral(leg.startLocation), leg });
      });
      const lastLeg = this.#fullLegs[this.#fullLegs.length - 1];
      markerPoints.push({ position: toLatLngLiteral(lastLeg.endLocation), leg: lastLeg });
    } else if (this.#fullPath.length > 0) {
      markerPoints.push({ position: toLatLngLiteral(this.#fullPath[0]) });
      markerPoints.push({ position: toLatLngLiteral(this.#fullPath[this.#fullPath.length - 1]) });
    }

    return markerPoints.map((point, index) => {
      const label = String.fromCharCode("A".charCodeAt(0) + (index % 26));
      const defaultOptions = { position: point.position, title: label };
      let markerOptions: google.maps.marker.AdvancedMarkerElementOptions;
      if (typeof options === "function") {
        markerOptions = options(defaultOptions, { index, totalMarkers: markerPoints.length, leg: point.leg });
      } else {
        markerOptions = { ...defaultOptions, ...(options ?? {}) };
      }

      // Use a lettered pin unless custom content was provided
      if (!markerOptions.content) {
        markerOptions = { ...markerOptions, content: new MigrationPinElement({ glyphText: label }).element };
      }
      return new MigrationMarker(markerOptions);
    });
  }
}

// google.maps.routes.GeocodedWaypoint
export interface GeocodedWaypoint {
  geocoderStatus?: unknown;
  intermediateWaypointRequestIndex?: number;
  partialMatch: boolean;
  placeId: string;
  types: string[];
}

// google.maps.routes.GeocodingResults
export interface GeocodingResults {
  destination?: GeocodedWaypoint;
  intermediates?: GeocodedWaypoint[];
  origin?: GeocodedWaypoint;
}

function lngLatToLatLngAltitude(coord: number[]): MigrationLatLngAltitude {
  return new MigrationLatLngAltitude({ lat: coord[1], lng: coord[0] });
}

function lngLatToDirectionalLocation(coord?: number[]): MigrationDirectionalLocation | undefined {
  return coord ? new MigrationDirectionalLocation({ lat: coord[1], lng: coord[0] }) : undefined;
}

function toLatLngLiteral(point?: MigrationLatLngAltitude): google.maps.LatLngLiteral | undefined {
  return point ? { lat: point.lat, lng: point.lng } : undefined;
}

// Returns the details for any type of Amazon Location leg, since they share the Summary/Departure/Arrival shape
function getAmazonLegDetails(leg: RouteLeg) {
  return leg.VehicleLegDetails ?? leg.PedestrianLegDetails ?? leg.FerryLegDetails ?? leg.TransitLegDetails;
}

/**
 * Amazon Location can split a single Google leg (the trip between two non-via waypoints) into multiple legs, e.g. when
 * part of the trip is a ferry, or for every walking/transit segment of a transit route. This groups the Amazon legs
 * back into Google legs.
 *
 * @param amazonLegs - The legs of an Amazon Location route
 * @param expectedLegCount - The number of legs Google would return (number of non-via intermediates + 1)
 */
export function groupAmazonLegs(amazonLegs: RouteLeg[], expectedLegCount: number): RouteLeg[][] {
  if (amazonLegs.length === 0) {
    return [];
  }
  if (amazonLegs.length === expectedLegCount) {
    return amazonLegs.map((leg) => [leg]);
  }
  if (expectedLegCount <= 1) {
    return [amazonLegs];
  }

  // Close a group whenever an Amazon leg arrives at one of the request waypoints
  const groups: RouteLeg[][] = [];
  let currentGroup: RouteLeg[] = [];
  amazonLegs.forEach((leg, index) => {
    currentGroup.push(leg);
    const arrivalWaypointIndex = getAmazonLegDetails(leg)?.Arrival?.Place?.WaypointIndex;
    if (arrivalWaypointIndex !== undefined || index === amazonLegs.length - 1) {
      groups.push(currentGroup);
      currentGroup = [];
    }
  });
  return groups;
}

/**
 * Converts the maneuver from the legacy format the getManeuver helper returns (e.g. "turn-left") into the
 * google.maps.routes maneuver format (e.g. "TURN_LEFT").
 *
 * @param step - The Amazon Location travel step
 */
export function getRouteManeuver(step: RouteVehicleTravelStep | RoutePedestrianTravelStep): string | undefined {
  // RouteVehicleTravelStepType.DEPART and RoutePedestrianTravelStepType.DEPART share the same value
  if (step.Type === RouteVehicleTravelStepType.DEPART) {
    return "DEPART";
  }

  const legacyManeuver = getManeuver(step);
  if (!legacyManeuver) {
    return undefined;
  }

  // Keep steps are the closest match to Google's fork maneuvers
  const [type, direction] = legacyManeuver.split("-");
  if (direction === "straight") {
    return "STRAIGHT";
  }
  const routeType = type === "keep" ? "fork" : type;
  return `${routeType}_${direction}`.toUpperCase();
}

function buildStepsFromTravelSteps(
  travelSteps: (RouteVehicleTravelStep | RoutePedestrianTravelStep)[],
  legGeometry: number[][],
  stepTravelMode: string,
  unitSystem: UnitSystem,
): MigrationRouteLegStep[] {
  return travelSteps.map((step, stepIndex) => {
    const startOffset = step.GeometryOffset ?? 0;
    const endOffset =
      stepIndex + 1 < travelSteps.length
        ? travelSteps[stepIndex + 1].GeometryOffset ?? legGeometry.length - 1
        : legGeometry.length - 1;
    const stepGeometry = legGeometry.slice(startOffset, endOffset + 1);
    const distance = step.Distance ?? 0;

    return new MigrationRouteLegStep({
      distanceMeters: distance,
      endLocation: lngLatToDirectionalLocation(legGeometry[endOffset]),
      instructions: step.Instruction,
      localizedValues: {
        distance: formatDistanceBasedOnUnitSystem(distance, unitSystem),
        staticDuration: formatSecondsAsGoogleDurationText(step.Duration),
      },
      maneuver: getRouteManeuver(step),
      path: stepGeometry.map(lngLatToLatLngAltitude),
      startLocation: lngLatToDirectionalLocation(legGeometry[startOffset]),
      staticDurationMillis: step.Duration * MILLIS_PER_SECOND,
      travelMode: stepTravelMode,
    });
  });
}

function buildTransitDetails(details: RouteTransitLegDetails): RouteTransitDetails {
  const departurePosition = details.Departure?.Place?.Position;
  const arrivalPosition = details.Arrival?.Place?.Position;
  return {
    arrivalStop: {
      name: details.Arrival?.Place?.Name,
      location: arrivalPosition ? lngLatToLatLngAltitude(arrivalPosition) : undefined,
    },
    arrivalTime: details.Arrival?.Time ? new Date(details.Arrival.Time) : undefined,
    departureStop: {
      name: details.Departure?.Place?.Name,
      location: departurePosition ? lngLatToLatLngAltitude(departurePosition) : undefined,
    },
    departureTime: details.Departure?.Time ? new Date(details.Departure.Time) : undefined,
    headsign: details.Transport?.Headsign,
    stopCount: (details.IntermediateStops?.length ?? 0) + 1,
    transitLine: {
      agencies: details.Agency ? [{ name: details.Agency.Name, url: details.Agency.Url }] : [],
      color: details.Transport?.Color,
      name: details.Transport?.LongRouteName ?? details.Transport?.RouteName,
      shortName: details.Transport?.RouteName,
      textColor: details.Transport?.TextColor,
      vehicle: { name: details.Transport?.Mode },
    },
  };
}

function buildStepsForAmazonLeg(leg: RouteLeg, travelMode: string, unitSystem: UnitSystem): MigrationRouteLegStep[] {
  const legGeometry = leg.Geometry?.LineString ?? [];
  const overview = getAmazonLegDetails(leg)?.Summary?.Overview;

  if (leg.VehicleLegDetails) {
    return buildStepsFromTravelSteps(leg.VehicleLegDetails.TravelSteps ?? [], legGeometry, travelMode, unitSystem);
  }

  if (leg.PedestrianLegDetails) {
    return buildStepsFromTravelSteps(
      leg.PedestrianLegDetails.TravelSteps ?? [],
      legGeometry,
      TravelMode.WALKING,
      unitSystem,
    );
  }

  // Ferry and transit legs are represented as a single step
  const distance = overview?.Distance ?? 0;
  const duration = overview?.Duration ?? 0;
  const step = new MigrationRouteLegStep({
    distanceMeters: distance,
    endLocation: lngLatToDirectionalLocation(legGeometry[legGeometry.length - 1]),
    localizedValues: {
      distance: formatDistanceBasedOnUnitSystem(distance, unitSystem),
      staticDuration: formatSecondsAsGoogleDurationText(duration),
    },
    path: legGeometry.map(lngLatToLatLngAltitude),
    startLocation: lngLatToDirectionalLocation(legGeometry[0]),
    staticDurationMillis: duration * MILLIS_PER_SECOND,
  });

  if (leg.FerryLegDetails) {
    step.instructions = leg.FerryLegDetails.TravelSteps?.[0]?.Instruction;
    step.maneuver = "FERRY";
    step.travelMode = travelMode;
  } else if (leg.TransitLegDetails) {
    const transitDetails = buildTransitDetails(leg.TransitLegDetails);
    const headsign = transitDetails.headsign ? ` towards ${transitDetails.headsign}` : "";
    step.instructions = `${transitDetails.transitLine.vehicle.name ?? "Transit"} ${
      transitDetails.transitLine.shortName ?? ""
    }${headsign}`.trim();
    step.transitDetails = transitDetails;
    step.travelMode = TravelMode.TRANSIT;
  }

  return [step];
}

function buildMultiModalSegments(steps: MigrationRouteLegStep[]): MultiModalSegment[] {
  const segments: MultiModalSegment[] = [];
  steps.forEach((step, index) => {
    const lastSegment = segments[segments.length - 1];
    if (lastSegment && lastSegment.travelMode === step.travelMode) {
      lastSegment.stepEndIndex = index;
    } else {
      segments.push({
        instructions: step.instructions,
        maneuver: step.maneuver,
        stepStartIndex: index,
        stepEndIndex: index,
        travelMode: step.travelMode,
      });
    }
  });
  return segments;
}

function convertAmazonLegGroup(
  group: RouteLeg[],
  travelMode: string,
  unitSystem: UnitSystem,
  trafficAware: boolean,
): MigrationRouteLeg {
  let distance = 0;
  let duration = 0;
  let staticDuration = 0;
  const path: MigrationLatLngAltitude[] = [];
  const steps: MigrationRouteLegStep[] = [];

  group.forEach((leg) => {
    const overview = getAmazonLegDetails(leg)?.Summary?.Overview;
    distance += overview?.Distance ?? 0;
    duration += overview?.Duration ?? 0;
    // TypicalDuration is only available on vehicle legs
    const typicalDuration = (overview as { TypicalDuration?: number })?.TypicalDuration;
    staticDuration += trafficAware && typicalDuration !== undefined ? typicalDuration : overview?.Duration ?? 0;

    (leg.Geometry?.LineString ?? []).forEach((coord) => path.push(lngLatToLatLngAltitude(coord)));
    steps.push(...buildStepsForAmazonLeg(leg, travelMode, unitSystem));
  });

  const firstDetails = getAmazonLegDetails(group[0]);
  const lastDetails = getAmazonLegDetails(group[group.length - 1]);
  const googleLeg = new MigrationRouteLeg({
    distanceMeters: distance,
    durationMillis: duration * MILLIS_PER_SECOND,
    endLocation: lngLatToDirectionalLocation(lastDetails?.Arrival?.Place?.Position),
    localizedValues: {
      distance: formatDistanceBasedOnUnitSystem(distance, unitSystem),
      duration: formatSecondsAsGoogleDurationText(duration),
      staticDuration: formatSecondsAsGoogleDurationText(staticDuration),
    },
    path: path,
    startLocation: lngLatToDirectionalLocation(firstDetails?.Departure?.Place?.Position),
    staticDurationMillis: staticDuration * MILLIS_PER_SECOND,
    steps: steps,
  });

  // Google only populates the steps overview for transit routes
  if (travelMode === TravelMode.TRANSIT) {
    googleLeg.stepsOverview = { multiModalSegments: buildMultiModalSegments(steps) };
  }

  return googleLeg;
}

// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { MigrationLatLng, PlacesServiceStatus } from "../common";
import { MigrationPlacesService } from "../places";
import * as turf from "@turf/turf";
import { UnitSystem, TravelMode } from "./defines";
import { usaGeoJson } from "./country_geojson/usa";
import { myanmarGeoJson } from "./country_geojson/myanmar";
import { liberiaGeoJson } from "./country_geojson/liberia";
import { Position } from "geojson";
import {
  CalculateRouteMatrixRequest,
  CalculateRoutesRequest,
  OptimizeWaypointsRequest,
  RoutePedestrianTravelStep,
  Route,
  RoutePedestrianTravelStepType,
  RouteTransitMode,
  RouteTravelMode,
  RouteVehicleTravelStep,
  RouteVehicleTravelStepType,
} from "@aws-sdk/client-geo-routes";
import { GeoPlacesClient, ReverseGeocodeCommand, ReverseGeocodeRequest } from "@aws-sdk/client-geo-places";
import { CountryGeoJSON } from "./country_geojson/countryType";

type TurfPolygon = ReturnType<typeof turf.polygon>;

const KILOMETERS_TO_MILES_CONSTANT = 0.621371;
const FEET_TO_MILES_CONSTANT = 5280; // 1 mile is 5,280 feet or 1.60934 kilometres

export interface ParseOrFindLocationResponse {
  locationLatLng: MigrationLatLng;
  position: [number, number];
  formatted_address?: string;
  place_id?: string;
  types?: string[];
}

export function parseOrFindLocations(
  locationInputs: (string | google.maps.LatLng | MigrationLatLng | google.maps.LatLngLiteral | google.maps.Place)[],
  placesService: MigrationPlacesService,
  findPlaceFromQueryFields: string[],
) {
  const locations = [];
  for (const locationInput of locationInputs) {
    locations.push(parseOrFindLocation(locationInput, placesService, findPlaceFromQueryFields));
  }
  return Promise.all(locations);
}

export function parseOrFindLocation(
  locationInput,
  placesService: MigrationPlacesService,
  findPlaceFromQueryFields: string[],
) {
  // The locationInput can be either a string to be geocoded, a Place, LatLng or LatLngLiteral
  // For query or placeId, we will need to perform a request to figure out the location.
  // Otherwise, for LatLng|LatLngLiteral we can just parse it.
  return new Promise((resolve, reject) => {
    // For a query, we use findPlaceFromQuery to retrieve the location
    if (typeof locationInput === "string" || typeof locationInput?.query === "string") {
      const query = locationInput?.query || locationInput;

      const findPlaceFromQueryRequest = {
        query: query,
        fields: findPlaceFromQueryFields,
      };

      placesService.findPlaceFromQuery(findPlaceFromQueryRequest, (results, status) => {
        if (status === PlacesServiceStatus.OK && results.length) {
          const locationLatLng = results[0].geometry.location;
          const position = [locationLatLng.lng(), locationLatLng.lat()];

          resolve({
            locationLatLng: locationLatLng,
            position: position,
            place_id: results[0].place_id,
            types: results[0].types,
            formatted_address: results[0].formatted_address,
          });
        } else {
          reject({});
        }
      });
    } else if (typeof locationInput?.placeId === "string") {
      // For a Place object with placeId, we use getDetails to retrieve the location
      const getDetailsRequest = {
        placeId: locationInput.placeId,
      };

      placesService.getDetails(getDetailsRequest, function (result, status) {
        if (status === PlacesServiceStatus.OK) {
          const locationLatLng = result.geometry.location;
          const position = [locationLatLng.lng(), locationLatLng.lat()];

          resolve({
            locationLatLng: locationLatLng,
            position: position,
            place_id: locationInput?.placeId,
            types: result.types,
            formatted_address: result.formatted_address,
          });
        } else {
          reject({});
        }
      });
    } else {
      // Otherwise, it's a LatLng|LatLngLiteral (explicitly or as Place.location)
      const latLngOrLiteral = locationInput?.location || locationInput;
      const latLng = new MigrationLatLng(latLngOrLiteral);

      resolve({
        locationLatLng: latLng,
        position: [latLng.lng(), latLng.lat()],
      });
    }
  });
}

export function formatSecondsAsGoogleDurationText(seconds) {
  // convert seconds to days, hours, and minutes, rounding up to whole minutes
  const days = Math.floor(seconds / 86400); // 1 day = 86400 seconds
  const remainingSeconds = seconds % 86400;
  const hours = Math.floor(remainingSeconds / 3600);
  const remainingMinuteSeconds = remainingSeconds % 3600;
  const minutes = Math.ceil(remainingMinuteSeconds / 60);

  // take care of the "1 day", "1 hour", or "1 min" edge case
  const dayString = days > 0 ? `${days === 1 ? `${days} day` : `${days} days`}` : "";
  const hourString = hours > 0 ? `${hours === 1 ? `${hours} hour` : `${hours} hours`}` : "";
  const minuteString = minutes > 0 ? `${minutes === 1 ? `${minutes} min` : `${minutes} mins`}` : "";

  // return day, hour, and minute strings only if they are set
  const parts = [dayString, hourString, minuteString].filter((str) => str !== "");
  return parts.join(" ");
}

/**
 * Populates avoidance options for Amazon Location Service routes based on Google Maps API request.
 *
 * This function takes a Google Maps Distance Matrix or Directions request and populates the corresponding Amazon
 * Location Service avoidance options in the input object.
 *
 * Avoidance options include:
 *
 * - Toll roads and transponders (if avoidTolls is true)
 * - Ferries (if avoidFerries is true)
 * - Controlled access highways (if avoidHighways is true)
 *
 * The function modifies the input object in-place, adding or updating the Avoid property.
 *
 * @param request - Google Maps API request object (DistanceMatrix or Directions)
 * @param input - Amazon Location Service request object to be populated
 */
export function populateAvoidOptions(
  request: google.maps.DistanceMatrixRequest | google.maps.DirectionsRequest,
  input: CalculateRouteMatrixRequest | CalculateRoutesRequest | OptimizeWaypointsRequest,
) {
  if (request.avoidTolls) {
    input.Avoid = {
      TollRoads: true,
      TollTransponders: true, // This property is not used by the OptimizeWaypointsRequest as it is not supported. We will keep it here for ease of use and simplified extensibility.
    };
  }

  if (request.avoidFerries) {
    input.Avoid = {
      ...input.Avoid,
      Ferries: true,
    };
  }

  if (request.avoidHighways) {
    input.Avoid = {
      ...input.Avoid,
      ControlledAccessHighways: true,
    };
  }
}

/**
 * Populates the TravelMode option in the Amazon Location Service request based on the travelMode specified in the
 * Google Maps request.
 *
 * @param options - The Google Maps request containing the travelMode option
 * @param input - The Amazon Location Service request to be populated
 */
export function populateTravelModeOption(
  options: google.maps.DirectionsRequest | google.maps.DistanceMatrixRequest,
  input: CalculateRoutesRequest | CalculateRouteMatrixRequest | OptimizeWaypointsRequest,
): void {
  if ("travelMode" in options) {
    switch (options.travelMode) {
      case TravelMode.DRIVING: {
        input.TravelMode = RouteTravelMode.CAR;
        break;
      }
      case TravelMode.WALKING: {
        input.TravelMode = RouteTravelMode.PEDESTRIAN;
        break;
      }
      case TravelMode.TRANSIT: {
        // Transit routing is not supported for route matrix or waypoint optimization
        if (!("Origins" in input) && !("Waypoints" in input)) {
          input.TravelMode = RouteTravelMode.TRANSIT;
        } else {
          console.warn(
            "TravelMode.TRANSIT is not supported for distance matrix or waypoint optimization requests and will be ignored.",
          );
        }
        break;
      }
    }
  }
}

// Maps Google TransitMode values to the corresponding Amazon RouteTransitMode values.
// Google uses coarse-grained modes; Amazon has a richer set so each Google mode
// expands to one or more Amazon modes.
const GOOGLE_TRANSIT_MODE_MAP: Record<string, RouteTransitMode[]> = {
  BUS: [RouteTransitMode.BUS, RouteTransitMode.BUS_RAPID_TRANSIT, RouteTransitMode.PRIVATE_BUS],
  RAIL: [
    RouteTransitMode.CITY_TRAIN,
    RouteTransitMode.HIGH_SPEED_TRAIN,
    RouteTransitMode.INTERCITY_TRAIN,
    RouteTransitMode.INTERREGIONAL_TRAIN,
    RouteTransitMode.REGIONAL_TRAIN,
    RouteTransitMode.LIGHT_RAIL,
    RouteTransitMode.MONORAIL,
    RouteTransitMode.FUNICULAR_RAILWAY,
  ],
  SUBWAY: [RouteTransitMode.SUBWAY],
  TRAIN: [
    RouteTransitMode.CITY_TRAIN,
    RouteTransitMode.HIGH_SPEED_TRAIN,
    RouteTransitMode.INTERCITY_TRAIN,
    RouteTransitMode.INTERREGIONAL_TRAIN,
    RouteTransitMode.REGIONAL_TRAIN,
  ],
  TRAM: [RouteTransitMode.LIGHT_RAIL],
};

export function populateTransitOptions(options: google.maps.DirectionsRequest, input: CalculateRoutesRequest): void {
  if (options.travelMode !== TravelMode.TRANSIT || !options.transitOptions?.modes?.length) {
    return;
  }

  const allowedModes = [
    ...new Set(options.transitOptions.modes.flatMap((mode) => GOOGLE_TRANSIT_MODE_MAP[mode] ?? [])),
  ];

  if (allowedModes.length > 0) {
    input.TravelModeOptions = {
      Transit: {
        AllowedModes: allowedModes,
      },
    };
  }
}

/**
 * Gets formatted addresses for an array of coordinate positions using reverse geocoding.
 *
 * @param client - GeoPlacesClient instance for reverse geocoding
 * @param positions - Array of [longitude, latitude] coordinates
 * @param callback - Function to receive the array of formatted addresses
 */
export function getReverseGeocodedAddresses(
  client: GeoPlacesClient,
  positions: number[][],
  callback: (addresses: string[]) => void,
) {
  if (positions.length === 0) {
    callback([]);
    return;
  }

  const geocodingPromises = positions.map((position) => {
    const request: ReverseGeocodeRequest = {
      QueryPosition: position,
    };
    const command = new ReverseGeocodeCommand(request);

    return client
      .send(command)
      .then((response) => response.ResultItems?.[0]?.Address?.Label || "")
      .catch((error) => {
        console.error("Error reverse geocoding position:", error);
        return "";
      });
  });

  Promise.all(geocodingPromises)
    .then((addresses) => callback(addresses))
    .catch((error) => {
      console.error("Error in reverse geocoding:", error);
      callback(new Array(positions.length).fill(""));
    });
}

/**
 * Creates Turf.js polygons from GeoJSON feature collection, handling both Polygon and MultiPolygon
 *
 * @param geojson - GeoJSON FeatureCollection containing country boundaries
 * @returns Array of Turf.js polygon features
 */
export function createPolygons(geojson: CountryGeoJSON): TurfPolygon[] {
  if (!geojson?.features) return [];

  return geojson.features.reduce((polygons: TurfPolygon[], feature) => {
    try {
      if (feature.geometry.type === "Polygon") {
        polygons.push(turf.polygon(feature.geometry.coordinates as Position[][]));
      } else if (feature.geometry.type === "MultiPolygon") {
        const multiCoords = feature.geometry.coordinates as Position[][][];
        multiCoords.forEach((polygonCoords) => {
          polygons.push(turf.polygon(polygonCoords));
        });
      }
    } catch (error) {
      console.error("Error creating polygon:", error);
    }
    return polygons;
  }, []);
}

// Initialize country polygons once
const usaPolygons = createPolygons(usaGeoJson as CountryGeoJSON);
const myanmarPolygons = createPolygons(myanmarGeoJson as CountryGeoJSON);
const liberiaPolygons = createPolygons(liberiaGeoJson as CountryGeoJSON);

/**
 * Determines if a point is within any polygon in the given array
 *
 * @param point - Turf.js point feature
 * @param polygons - Array of Turf.js polygon features
 * @returns Boolean indicating if point is within any polygon
 */
export function isPointInPolygons(point: number[], polygons: TurfPolygon[]): boolean {
  if (!point || polygons.length === 0) return false;
  // Check all polygons for point to be in any of them
  return polygons.some((polygon) => polygon && turf.booleanPointInPolygon(point, polygon));
}

/**
 * Determines the appropriate unit system based on the country of the provided coordinates. Returns UnitSystem.IMPERIAL
 * for addresses in US, Liberia, and Myanmar, and UnitSystem.METRIC for all other countries.
 *
 * @param options - Object containing unitSystem preference
 * @param originPoint - LatLong values as number[] containing location information
 * @returns UnitSystem.IMPERIAL if location is in USA, Myanmar, or Liberia; UnitSystem.METRIC otherwise
 */
export function getUnitSystem(
  options: google.maps.DirectionsRequest | google.maps.DistanceMatrixRequest,
  originPoint: number[],
): UnitSystem {
  if (!options) {
    return UnitSystem.METRIC;
  }

  if (options?.unitSystem !== undefined) {
    return options.unitSystem;
  }

  // We do not need to flip these coordinates since originPoint is already in Lng Lat format
  const flag = isPointInImperialCountry(originPoint);
  return flag ? UnitSystem.IMPERIAL : UnitSystem.METRIC;
}

/**
 * Determines if a point is within any of the imperial unit system countries
 *
 * @param coordinates - [longitude, latitude] array
 * @returns Boolean indicating if point is within an imperial unit system country
 */
export function isPointInImperialCountry(coordinates: number[]): boolean {
  return (
    isPointInPolygons(coordinates, usaPolygons) ||
    isPointInPolygons(coordinates, myanmarPolygons) ||
    isPointInPolygons(coordinates, liberiaPolygons)
  );
}

/**
 * Formats a distance value based on the specified unit system (metric or imperial).
 *
 * Metric formatting rules:
 *
 * 1. < 1 km: Format in meters, rounded to nearest meter ("750 m")
 * 2. 1 km to 999 km: Format in km with one decimal place ("12.5 km", "542.0 km")
 * 3. > = 1000 km: Format in km with no decimal places and thousands separator ("1,234 km")
 *
 * Imperial formatting rules:
 *
 * 1. < 0.1 miles: Format in feet, rounded to nearest foot ("528 ft")
 * 2. 0.1 miles to 999 miles: Format in miles with one decimal place ("0.5 mi", "12.0 mi", "542.0 mi")
 * 3. > = 1000 miles: Format in miles with no decimal places and thousands separator ("1,234 mi")
 *
 * @param meters - The distance in meters
 * @param unitSystem - UnitSystem preference
 * @returns Formatted distance string with unit suffix
 */
export function formatDistanceBasedOnUnitSystem(meters: number, unitSystem: UnitSystem): string {
  const kilometers = meters / 1000;

  if (unitSystem === UnitSystem.IMPERIAL) {
    const miles = kilometers * KILOMETERS_TO_MILES_CONSTANT;
    return formatImperialDistance(miles);
  }
  return formatMetricDistance(kilometers, meters);
}

function formatImperialDistance(miles: number): string {
  if (miles < 0.1) return `${Math.round(miles * FEET_TO_MILES_CONSTANT)} ft`;
  if (miles < 1000) return `${numberFormatter.format(miles)} mi`;
  return `${largeNumberFormatter.format(miles)} mi`;
}

function formatMetricDistance(km: number, meters: number): string {
  if (km < 1) return `${Math.round(meters)} m`;
  if (km < 1000) return `${numberFormatter.format(km)} km`;
  return `${largeNumberFormatter.format(km)} km`;
}

// pre-configured formatter for numbers that may have 1 decimal place
export const numberFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

// pre-configured formatter for large numbers with thousands separators and no decimals
export const largeNumberFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  useGrouping: true,
});

/**
 * Use a RouteVehicleTravelStep or RoutePedestrianTravelStep to get a corresponding maneuver response field in Google's
 * google.maps.DirectionsStep.
 *
 * Our Amazon Location steps have StepDetails for different step types (e.g. turn, keep, exit, etc...)
 *
 * Examples of maneuver response field in google.maps.DirectionsStep are things like: keep-left, turn-right, ramp-left,
 * etc...
 *
 * @param step - The Amazon Location route step (RouteVehicleTravelStep | RoutePedestrianTravelStep)
 * @returns Formatted string describing maneuver
 */
export const getManeuver = (step: RouteVehicleTravelStep | RoutePedestrianTravelStep): string => {
  switch (step.Type) {
    // In Amazon responses we sometimes get RAMP vs. EXIT, but they are both considered
    // the same for Google's maneuver.
    // Also, these are only applicable for the RouteVehicleTravelStep (since for walking
    // people don't take exit ramps), so we have to do an additional check since the
    // RampStepDetails/ExitStepDetails won't exist on RoutePedestrianTravelStep.
    case RouteVehicleTravelStepType.RAMP: {
      if ("RampStepDetails" in step) {
        return `ramp-${step.RampStepDetails.SteeringDirection}`.toLowerCase();
      }
      break;
    }
    case RouteVehicleTravelStepType.EXIT: {
      if ("ExitStepDetails" in step) {
        return `ramp-${step.ExitStepDetails.SteeringDirection}`.toLowerCase();
      }
      break;
    }
    case RouteVehicleTravelStepType.U_TURN: {
      if ("UTurnStepDetails" in step) {
        return `uturn-${step.UTurnStepDetails.SteeringDirection}`.toLowerCase();
      }
      break;
    }

    // Both RouteVehicleTravelStep and RoutePedestrianTravelStep have
    // TurnStepDetails, KeepStepDetails, and RoundaboutStepDetails
    case RouteVehicleTravelStepType.TURN:
    case RoutePedestrianTravelStepType.TURN: {
      return `turn-${step.TurnStepDetails.SteeringDirection}`.toLowerCase();
    }
    case RouteVehicleTravelStepType.KEEP:
    case RoutePedestrianTravelStepType.KEEP: {
      return `keep-${step.KeepStepDetails.SteeringDirection}`.toLowerCase();
    }
    case RouteVehicleTravelStepType.ROUNDABOUT_ENTER:
    case RouteVehicleTravelStepType.ROUNDABOUT_EXIT:
    case RouteVehicleTravelStepType.ROUNDABOUT_PASS:
    case RoutePedestrianTravelStepType.ROUNDABOUT_ENTER:
    case RoutePedestrianTravelStepType.ROUNDABOUT_EXIT:
    case RoutePedestrianTravelStepType.ROUNDABOUT_PASS: {
      const stepDetails =
        step.RoundaboutEnterStepDetails || step.RoundaboutExitStepDetails || step.RoundaboutPassStepDetails;
      return `roundabout-${stepDetails.SteeringDirection}`.toLowerCase();
    }
  }

  return "";
};

/**
 * Gets a summary string of the route based on major road or route names.
 *
 * Behavior:
 *
 * - Returns empty string if no road labels exist or no valid road names are found
 * - Returns a single road name if only one valid road name exists
 * - Returns a single road name if first and last valid road names are identical
 * - Returns "Road A and Road B" format when first and last valid road names are different
 *
 * Examples:
 *
 * - [null, "Second", "Third"] -> "Second and Third"
 * - ["First", null, "Third"] -> "First and Third"
 * - [null, "Same", "Same"] -> "Same"
 * - ["Only"] -> "Only"
 * - [null, undefined, "Valid"] -> "Valid"
 * - [null, undefined] -> ""
 *
 * @param route The route containing MajorRoadLabels
 * @returns Formatted summary string of the route
 */
export function getRouteSummary(route: Route): string {
  // For transit routes, summarize using the transit line names across all legs
  const transitLegs = route.Legs?.filter((leg) => leg.TransitLegDetails);
  if (transitLegs?.length) {
    const lineNames = transitLegs
      .map((leg) => leg.TransitLegDetails.Transport?.RouteName || leg.TransitLegDetails.Transport?.LongRouteName)
      .filter(Boolean);
    return lineNames.length ? lineNames.join(", ") : "";
  }

  if (!route.MajorRoadLabels) {
    return "";
  }

  // Get valid road or route names, filtering out undefined/null values
  const validRoads = route.MajorRoadLabels.map((label) => label?.RoadName?.Value || label?.RouteNumber?.Value).filter(
    (roadName) => roadName,
  );

  if (!validRoads.length) {
    return "";
  }

  if (validRoads.length === 1) {
    return validRoads[0];
  }

  const firstValidRoad = validRoads[0];
  const lastValidRoad = validRoads[validRoads.length - 1];

  if (firstValidRoad === lastValidRoad) {
    return firstValidRoad;
  }

  // Return combination of first and last valid roads
  return `${firstValidRoad} and ${lastValidRoad}`;
}

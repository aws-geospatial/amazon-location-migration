// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

export enum UnitSystem {
  IMPERIAL = 0.0,
  METRIC = 1.0,
}

export enum TravelMode {
  DRIVING = "DRIVING",
  WALKING = "WALKING",
  BICYCLING = "BICYCLING",
  TRANSIT = "TRANSIT",
}

// google.maps.TravelMode.TWO_WHEELER, which is only supported by the newer google.maps.routes APIs. It is kept out
// of the TravelMode enum so that the enum stays assignable to the legacy google.maps.TravelMode type.
export const TWO_WHEELER_TRAVEL_MODE = "TWO_WHEELER";

// google.maps.routes.RoutingPreference
export enum RoutingPreference {
  TRAFFIC_AWARE = "TRAFFIC_AWARE",
  TRAFFIC_AWARE_OPTIMAL = "TRAFFIC_AWARE_OPTIMAL",
  TRAFFIC_UNAWARE = "TRAFFIC_UNAWARE",
}

// google.maps.routes.PolylineQuality
export enum PolylineQuality {
  HIGH_QUALITY = "HIGH_QUALITY",
  OVERVIEW = "OVERVIEW",
}

// google.maps.TrafficModel
export enum TrafficModel {
  BEST_GUESS = "bestguess",
  OPTIMISTIC = "optimistic",
  PESSIMISTIC = "pessimistic",
}

// google.maps.TransitRoutePreference
export enum TransitRoutePreference {
  FEWER_TRANSFERS = "FEWER_TRANSFERS",
  LESS_WALKING = "LESS_WALKING",
}

// google.maps.routes.RouteMatrixItemCondition
export enum RouteMatrixItemCondition {
  ROUTE_EXISTS = "ROUTE_EXISTS",
  ROUTE_NOT_FOUND = "ROUTE_NOT_FOUND",
}

export enum DistanceMatrixStatus {
  INVALID_REQUEST = "INVALID_REQUEST",
  MAX_DIMENSIONS_EXCEEDED = "MAX_DIMENSIONS_EXCEEDED",
  MAX_ELEMENTS_EXCEEDED = "MAX_ELEMENTS_EXCEEDED",
  OK = "OK",
  OVER_QUERY_LIMIT = "OVER_QUERY_LIMIT",
  REQUEST_DENIED = "REQUEST_DENIED",
  UNKNOWN_ERROR = "UNKNOWN_ERROR",
}

export enum DistanceMatrixElementStatus {
  OK = "OK",
  ZERO_RESULTS = "ZERO_RESULTS",
  NOT_FOUND = "NOT_FOUND",
}

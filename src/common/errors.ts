// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// Migration versions of Google's error classes, plus a helper that converts errors from the AWS SDK into them.
// https://developers.google.com/maps/documentation/javascript/reference/errors

import { DistanceMatrixStatus } from "../directions/defines";
import { DirectionsStatus, GeocoderStatus, MapsNetworkErrorEndpoint, PlacesServiceStatus } from "./defines";

// google.maps.MapsNetworkError
export class MigrationMapsNetworkError extends Error {
  // The status that identifies the type of error, e.g. google.maps.PlacesServiceStatus or google.maps.RPCStatus
  code: string;
  endpoint: MapsNetworkErrorEndpoint;
  // Not part of Google's API. This SDK used to reject with a { status } object, so status is kept equal to code
  // for code that still reads it.
  status: string;

  constructor(message: string, endpoint: MapsNetworkErrorEndpoint, code: string) {
    // Google formats the message as "<endpoint>: <code>: <message>"
    super(`${endpoint}: ${code}: ${message}`);
    this.name = "MapsNetworkError";
    this.code = code;
    this.endpoint = endpoint;
    this.status = code;
  }
}

// google.maps.MapsRequestError, the equivalent of an HTTP 4xx error
export class MigrationMapsRequestError extends MigrationMapsNetworkError {
  constructor(message: string, endpoint: MapsNetworkErrorEndpoint, code: string) {
    super(message, endpoint, code);
    this.name = "MapsRequestError";
  }
}

// google.maps.MapsServerError, the equivalent of an HTTP 5xx error
export class MigrationMapsServerError extends MigrationMapsNetworkError {
  constructor(message: string, endpoint: MapsNetworkErrorEndpoint, code: string) {
    super(message, endpoint, code);
    this.name = "MapsServerError";
  }
}

// The status code a Google service reports for each kind of error. Each service has its own set of statuses.
export interface MapsErrorCodes<T extends string = string> {
  invalidRequest: T; // The request failed validation (e.g. ValidationException, HTTP 400)
  requestDenied: T; // The caller isn't allowed to make the request (e.g. AccessDeniedException, HTTP 401/403)
  notFound: T; // The requested resource doesn't exist (e.g. ResourceNotFoundException, HTTP 404)
  overQueryLimit: T; // The caller was throttled (e.g. ThrottlingException, HTTP 429)
  serverError: T; // The service failed (e.g. InternalServerException, HTTP 5xx)
  unavailable: T; // The service is temporarily unavailable (HTTP 503)
  networkError: T; // The request never got a response (e.g. a failed fetch)
  unknown: T; // Anything else
}

// google.maps.places.PlacesServiceStatus, used by the legacy PlacesService and AutocompleteService
export const PLACES_SERVICE_ERROR_CODES: MapsErrorCodes<PlacesServiceStatus> = {
  invalidRequest: PlacesServiceStatus.INVALID_REQUEST,
  requestDenied: PlacesServiceStatus.REQUEST_DENIED,
  notFound: PlacesServiceStatus.NOT_FOUND,
  overQueryLimit: PlacesServiceStatus.OVER_QUERY_LIMIT,
  serverError: PlacesServiceStatus.UNKNOWN_ERROR,
  unavailable: PlacesServiceStatus.UNKNOWN_ERROR,
  networkError: PlacesServiceStatus.UNKNOWN_ERROR,
  unknown: PlacesServiceStatus.UNKNOWN_ERROR,
};

// google.maps.DirectionsStatus, used by DirectionsService
export const DIRECTIONS_ERROR_CODES: MapsErrorCodes<DirectionsStatus> = {
  invalidRequest: DirectionsStatus.INVALID_REQUEST,
  requestDenied: DirectionsStatus.REQUEST_DENIED,
  notFound: DirectionsStatus.NOT_FOUND,
  overQueryLimit: DirectionsStatus.OVER_QUERY_LIMIT,
  serverError: DirectionsStatus.UNKNOWN_ERROR,
  unavailable: DirectionsStatus.UNKNOWN_ERROR,
  networkError: DirectionsStatus.UNKNOWN_ERROR,
  unknown: DirectionsStatus.UNKNOWN_ERROR,
};

// google.maps.DistanceMatrixStatus, used by DistanceMatrixService. It has no NOT_FOUND status.
export const DISTANCE_MATRIX_ERROR_CODES: MapsErrorCodes<DistanceMatrixStatus> = {
  invalidRequest: DistanceMatrixStatus.INVALID_REQUEST,
  requestDenied: DistanceMatrixStatus.REQUEST_DENIED,
  notFound: DistanceMatrixStatus.INVALID_REQUEST,
  overQueryLimit: DistanceMatrixStatus.OVER_QUERY_LIMIT,
  serverError: DistanceMatrixStatus.UNKNOWN_ERROR,
  unavailable: DistanceMatrixStatus.UNKNOWN_ERROR,
  networkError: DistanceMatrixStatus.UNKNOWN_ERROR,
  unknown: DistanceMatrixStatus.UNKNOWN_ERROR,
};

// google.maps.GeocoderStatus, used by Geocoder. It has no NOT_FOUND status, and uses ERROR for a failure to
// contact the servers.
export const GEOCODER_ERROR_CODES: MapsErrorCodes<GeocoderStatus> = {
  invalidRequest: GeocoderStatus.INVALID_REQUEST,
  requestDenied: GeocoderStatus.REQUEST_DENIED,
  notFound: GeocoderStatus.ZERO_RESULTS,
  overQueryLimit: GeocoderStatus.OVER_QUERY_LIMIT,
  serverError: GeocoderStatus.UNKNOWN_ERROR,
  unavailable: GeocoderStatus.UNKNOWN_ERROR,
  networkError: GeocoderStatus.ERROR,
  unknown: GeocoderStatus.UNKNOWN_ERROR,
};

// google.maps.RPCStatus, used by the newer APIs (Place, AutocompleteSuggestion, Route and RouteMatrix)
export const RPC_ERROR_CODES: MapsErrorCodes = {
  invalidRequest: "INVALID_ARGUMENT",
  requestDenied: "PERMISSION_DENIED",
  notFound: "NOT_FOUND",
  overQueryLimit: "RESOURCE_EXHAUSTED",
  serverError: "INTERNAL",
  unavailable: "UNAVAILABLE",
  networkError: "UNAVAILABLE",
  unknown: "UNKNOWN",
};

type MapsErrorKind = keyof MapsErrorCodes;

// A Google error whose code (and status) is one of the calling service's statuses
export type MigrationMapsError<T extends string> = MigrationMapsNetworkError & { code: T; status: T };

// Which Google error class each kind of error becomes
const REQUEST_ERROR_KINDS: MapsErrorKind[] = ["invalidRequest", "requestDenied", "notFound", "overQueryLimit"];
const NETWORK_ERROR_KINDS: MapsErrorKind[] = ["networkError"];

// Error names for requests that never got a response
const NETWORK_ERROR_NAMES = ["AbortError", "NetworkError", "NetworkingError", "TimeoutError"];

// The parts of an AWS SDK v3 ServiceException (from @smithy/smithy-client) that we read
interface AmazonErrorShape {
  name?: string;
  message?: string;
  $fault?: "client" | "server";
  $metadata?: { httpStatusCode?: number };
}

function getAmazonErrorKind(error: AmazonErrorShape): { kind: MapsErrorKind; isClientFault: boolean } {
  const name = error.name;
  const httpStatusCode = error.$metadata?.httpStatusCode;
  const hasServiceResponse = error.$fault !== undefined || httpStatusCode !== undefined;

  // A request that never got a response has no $fault or HTTP status. The AWS SDK's retry middleware still adds
  // $metadata (attempts) to the error, which tells a failed fetch (a TypeError) apart from a TypeError thrown by our
  // own code while converting a response.
  if (!hasServiceResponse) {
    const isFailedFetch = error.$metadata !== undefined && error instanceof TypeError;
    const isNetworkError = isFailedFetch || NETWORK_ERROR_NAMES.includes(name);
    return { kind: isNetworkError ? "networkError" : "unknown", isClientFault: false };
  }

  const isClientFault =
    error.$fault === "client" || (error.$fault === undefined && httpStatusCode >= 400 && httpStatusCode < 500);

  if (name === "ThrottlingException" || httpStatusCode === 429) {
    return { kind: "overQueryLimit", isClientFault };
  }
  if (name === "AccessDeniedException" || name === "UnauthorizedException" || [401, 403].includes(httpStatusCode)) {
    return { kind: "requestDenied", isClientFault };
  }
  if (name === "ValidationException" || httpStatusCode === 400) {
    return { kind: "invalidRequest", isClientFault };
  }
  if (name === "ResourceNotFoundException" || httpStatusCode === 404) {
    return { kind: "notFound", isClientFault };
  }
  if (name === "ServiceUnavailableException" || httpStatusCode === 503) {
    return { kind: "unavailable", isClientFault };
  }
  if (name === "InternalServerException" || error.$fault === "server" || httpStatusCode >= 500) {
    return { kind: "serverError", isClientFault };
  }

  return { kind: "unknown", isClientFault };
}

function createMapsError<T extends string>(
  kind: MapsErrorKind,
  isClientFault: boolean,
  message: string,
  endpoint: MapsNetworkErrorEndpoint,
  codes: MapsErrorCodes<T>,
): MigrationMapsError<T> {
  const code = codes[kind];

  if (NETWORK_ERROR_KINDS.includes(kind)) {
    return new MigrationMapsNetworkError(message, endpoint, code) as MigrationMapsError<T>;
  }
  if (REQUEST_ERROR_KINDS.includes(kind) || (kind === "unknown" && isClientFault)) {
    return new MigrationMapsRequestError(message, endpoint, code) as MigrationMapsError<T>;
  }

  // Throttling, server faults and anything we can't identify
  return new MigrationMapsServerError(message, endpoint, code) as MigrationMapsError<T>;
}

/**
 * Converts an error thrown by an AWS SDK v3 client (or by fetch) into the Google error class for it:
 *
 * - Client faults (validation, access denied, not found) become MapsRequestError
 * - Server faults, throttling and errors we can't identify become MapsServerError
 * - Network failures (no response from the service) become MapsNetworkError
 *
 * @param error - The error that was thrown
 * @param endpoint - The Google endpoint of the calling API
 * @param codes - The status codes of the calling Google service
 */
export function convertAmazonErrorToGoogle<T extends string>(
  error: unknown,
  endpoint: MapsNetworkErrorEndpoint,
  codes: MapsErrorCodes<T>,
): MigrationMapsError<T> {
  const amazonError: AmazonErrorShape = error && typeof error === "object" ? (error as AmazonErrorShape) : {};
  const { kind, isClientFault } = getAmazonErrorKind(amazonError);
  const message = amazonError.message || amazonError.name || "The request could not be processed.";

  return createMapsError(kind, isClientFault, message, endpoint, codes);
}

/**
 * Converts a status that one Google service reported (e.g. a PlacesServiceStatus from a PlacesService callback) into
 * the Google error for another service (e.g. Geocoder), for APIs that are built on top of another migration API.
 *
 * @param status - The status that was reported
 * @param statusCodes - The status codes of the service that reported the status
 * @param endpoint - The Google endpoint of the calling API
 * @param codes - The status codes of the calling Google service
 */
export function convertStatusToGoogleError<T extends string>(
  status: string,
  statusCodes: MapsErrorCodes,
  endpoint: MapsNetworkErrorEndpoint,
  codes: MapsErrorCodes<T>,
): MigrationMapsError<T> {
  // Several kinds can share one status (e.g. UNKNOWN_ERROR), so the first match wins. The kinds are listed in the
  // order of MapsErrorCodes, so a shared UNKNOWN_ERROR is treated as a server error.
  const kind = (Object.keys(statusCodes) as MapsErrorKind[]).find((key) => statusCodes[key] === status) ?? "unknown";

  return createMapsError(kind, false, `The request failed with status ${status}.`, endpoint, codes);
}

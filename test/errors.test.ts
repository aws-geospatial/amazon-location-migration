// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  AccessDeniedException,
  GeoPlacesClient,
  GeoPlacesServiceException,
  InternalServerException,
  ThrottlingException,
  ValidationException,
} from "@aws-sdk/client-geo-places";
import { GeoRoutesClient } from "@aws-sdk/client-geo-routes";

import {
  convertAmazonErrorToGoogle,
  convertStatusToGoogleError,
  DIRECTIONS_ERROR_CODES,
  DirectionsStatus,
  DISTANCE_MATRIX_ERROR_CODES,
  GEOCODER_ERROR_CODES,
  GeocoderStatus,
  MapsNetworkErrorEndpoint,
  MigrationMapsNetworkError,
  MigrationMapsRequestError,
  MigrationMapsServerError,
  PLACES_SERVICE_ERROR_CODES,
  PlacesServiceStatus,
  RPC_ERROR_CODES,
} from "../src/common";
import {
  DistanceMatrixStatus,
  MigrationDirectionsService,
  MigrationDistanceMatrixService,
  MigrationRoute,
  MigrationRouteMatrix,
  TravelMode,
} from "../src/directions";
import { MigrationGeocoder } from "../src/geocoder";
import {
  MigrationAutocompleteService,
  MigrationAutocompleteSuggestion,
  MigrationPlace,
  MigrationPlacesService,
} from "../src/places";

// Spy on console.error so we can verify it gets called in error cases
jest.spyOn(console, "error").mockImplementation(() => {});

afterEach(() => {
  jest.clearAllMocks();
});

const testEndpoint = MapsNetworkErrorEndpoint.PLACES_DETAILS;

function metadata(httpStatusCode?: number) {
  return { httpStatusCode, attempts: 1, totalRetryDelay: 0 };
}

const validationError = new ValidationException({
  message: "Validation failed",
  $metadata: metadata(400),
  Message: "Validation failed",
  Reason: "Missing",
  FieldList: [],
});
const accessDeniedError = new AccessDeniedException({
  message: "Access denied",
  $metadata: metadata(403),
  Message: "Access denied",
});
const throttlingError = new ThrottlingException({
  message: "Rate exceeded",
  $metadata: metadata(429),
  Message: "Rate exceeded",
});
const internalServerError = new InternalServerException({
  message: "Internal failure",
  $metadata: metadata(500),
  Message: "Internal failure",
});

// Errors the service can return that aren't modeled by the SDK
function unmodeledError(name: string, httpStatusCode: number, fault: "client" | "server") {
  return new GeoPlacesServiceException({
    name,
    message: name,
    $fault: fault,
    $metadata: metadata(httpStatusCode),
  });
}

// A failed fetch, after the AWS SDK's retry middleware added $metadata to it
function failedFetchError() {
  const error = new TypeError("Failed to fetch");
  Object.assign(error, { $metadata: { attempts: 3, totalRetryDelay: 100 } });
  return error;
}

describe("Google error classes", () => {
  test("MapsRequestError and MapsServerError extend MapsNetworkError, which extends Error", () => {
    const requestError = new MigrationMapsRequestError("bad", testEndpoint, PlacesServiceStatus.INVALID_REQUEST);
    const serverError = new MigrationMapsServerError("oops", testEndpoint, PlacesServiceStatus.UNKNOWN_ERROR);
    const networkError = new MigrationMapsNetworkError("offline", testEndpoint, PlacesServiceStatus.UNKNOWN_ERROR);

    expect(requestError).toBeInstanceOf(MigrationMapsNetworkError);
    expect(requestError).toBeInstanceOf(Error);
    expect(serverError).toBeInstanceOf(MigrationMapsNetworkError);
    expect(serverError).toBeInstanceOf(Error);
    expect(networkError).toBeInstanceOf(Error);
    expect(networkError).not.toBeInstanceOf(MigrationMapsRequestError);
    expect(networkError).not.toBeInstanceOf(MigrationMapsServerError);

    expect(requestError.name).toStrictEqual("MapsRequestError");
    expect(serverError.name).toStrictEqual("MapsServerError");
    expect(networkError.name).toStrictEqual("MapsNetworkError");
  });

  test("sets code, endpoint, status and Google's message format", () => {
    const error = new MigrationMapsRequestError("bad", testEndpoint, PlacesServiceStatus.INVALID_REQUEST);

    expect(error.code).toStrictEqual(PlacesServiceStatus.INVALID_REQUEST);
    expect(error.endpoint).toStrictEqual(testEndpoint);
    expect(error.status).toStrictEqual(PlacesServiceStatus.INVALID_REQUEST);
    expect(error.message).toStrictEqual("PLACES_DETAILS: INVALID_REQUEST: bad");
  });
});

describe("convertAmazonErrorToGoogle", () => {
  test.each([
    ["ValidationException", validationError, MigrationMapsRequestError, "INVALID_REQUEST", "INVALID_ARGUMENT"],
    ["AccessDeniedException", accessDeniedError, MigrationMapsRequestError, "REQUEST_DENIED", "PERMISSION_DENIED"],
    [
      "UnauthorizedException (401)",
      unmodeledError("UnauthorizedException", 401, "client"),
      MigrationMapsRequestError,
      "REQUEST_DENIED",
      "PERMISSION_DENIED",
    ],
    [
      "ResourceNotFoundException (404)",
      unmodeledError("ResourceNotFoundException", 404, "client"),
      MigrationMapsRequestError,
      "NOT_FOUND",
      "NOT_FOUND",
    ],
    ["ThrottlingException", throttlingError, MigrationMapsRequestError, "OVER_QUERY_LIMIT", "RESOURCE_EXHAUSTED"],
    ["InternalServerException", internalServerError, MigrationMapsServerError, "UNKNOWN_ERROR", "INTERNAL"],
    [
      "ServiceUnavailableException (503)",
      unmodeledError("ServiceUnavailableException", 503, "server"),
      MigrationMapsServerError,
      "UNKNOWN_ERROR",
      "UNAVAILABLE",
    ],
    [
      "another client fault (409)",
      unmodeledError("ConflictException", 409, "client"),
      MigrationMapsRequestError,
      "UNKNOWN_ERROR",
      "UNKNOWN",
    ],
    ["a failed fetch", failedFetchError(), MigrationMapsNetworkError, "UNKNOWN_ERROR", "UNAVAILABLE"],
    [
      "a request timeout",
      Object.assign(new Error("Request did not complete within 1000 ms"), { name: "TimeoutError" }),
      MigrationMapsNetworkError,
      "UNKNOWN_ERROR",
      "UNAVAILABLE",
    ],
    [
      "an aborted request",
      Object.assign(new Error("Request aborted"), { name: "AbortError" }),
      MigrationMapsNetworkError,
      "UNKNOWN_ERROR",
      "UNAVAILABLE",
    ],
    [
      "a TypeError from our own code",
      new TypeError("x is undefined"),
      MigrationMapsServerError,
      "UNKNOWN_ERROR",
      "UNKNOWN",
    ],
    ["a plain Error", new Error("Something broke"), MigrationMapsServerError, "UNKNOWN_ERROR", "UNKNOWN"],
    ["undefined", undefined, MigrationMapsServerError, "UNKNOWN_ERROR", "UNKNOWN"],
  ])("converts %s", (_description, error, errorClass, legacyCode, rpcCode) => {
    const legacyError = convertAmazonErrorToGoogle(error, testEndpoint, PLACES_SERVICE_ERROR_CODES);
    expect(legacyError).toBeInstanceOf(errorClass);
    expect(legacyError.constructor).toBe(errorClass);
    expect(legacyError.code).toStrictEqual(legacyCode);
    expect(legacyError.status).toStrictEqual(legacyCode);
    expect(legacyError.endpoint).toStrictEqual(testEndpoint);

    const rpcError = convertAmazonErrorToGoogle(error, testEndpoint, RPC_ERROR_CODES);
    expect(rpcError.constructor).toBe(errorClass);
    expect(rpcError.code).toStrictEqual(rpcCode);
    expect(rpcError.status).toStrictEqual(rpcCode);
  });

  test("uses the HTTP status code when the error has no $fault", () => {
    const error = { name: "UnknownError", message: "Bad request", $metadata: metadata(400) };

    const googleError = convertAmazonErrorToGoogle(error, testEndpoint, PLACES_SERVICE_ERROR_CODES);

    expect(googleError).toBeInstanceOf(MigrationMapsRequestError);
    expect(googleError.code).toStrictEqual(PlacesServiceStatus.INVALID_REQUEST);
  });

  test("includes the AWS error message", () => {
    const googleError = convertAmazonErrorToGoogle(accessDeniedError, testEndpoint, PLACES_SERVICE_ERROR_CODES);

    expect(googleError.message).toStrictEqual("PLACES_DETAILS: REQUEST_DENIED: Access denied");
  });

  test("uses each service's statuses", () => {
    const notFoundError = unmodeledError("ResourceNotFoundException", 404, "client");

    expect(convertAmazonErrorToGoogle(notFoundError, testEndpoint, DIRECTIONS_ERROR_CODES).code).toStrictEqual(
      DirectionsStatus.NOT_FOUND,
    );
    // DistanceMatrixStatus and GeocoderStatus have no NOT_FOUND
    expect(convertAmazonErrorToGoogle(notFoundError, testEndpoint, DISTANCE_MATRIX_ERROR_CODES).code).toStrictEqual(
      DistanceMatrixStatus.INVALID_REQUEST,
    );
    expect(convertAmazonErrorToGoogle(notFoundError, testEndpoint, GEOCODER_ERROR_CODES).code).toStrictEqual(
      GeocoderStatus.ZERO_RESULTS,
    );
    // GeocoderStatus.ERROR means the servers couldn't be contacted
    expect(convertAmazonErrorToGoogle(failedFetchError(), testEndpoint, GEOCODER_ERROR_CODES).code).toStrictEqual(
      GeocoderStatus.ERROR,
    );
  });
});

describe("convertStatusToGoogleError", () => {
  test.each([
    [PlacesServiceStatus.REQUEST_DENIED, MigrationMapsRequestError, GeocoderStatus.REQUEST_DENIED],
    [PlacesServiceStatus.INVALID_REQUEST, MigrationMapsRequestError, GeocoderStatus.INVALID_REQUEST],
    [PlacesServiceStatus.NOT_FOUND, MigrationMapsRequestError, GeocoderStatus.ZERO_RESULTS],
    [PlacesServiceStatus.OVER_QUERY_LIMIT, MigrationMapsRequestError, GeocoderStatus.OVER_QUERY_LIMIT],
    [PlacesServiceStatus.UNKNOWN_ERROR, MigrationMapsServerError, GeocoderStatus.UNKNOWN_ERROR],
    [PlacesServiceStatus.ZERO_RESULTS, MigrationMapsServerError, GeocoderStatus.UNKNOWN_ERROR],
  ])("converts PlacesServiceStatus %s into a Geocoder error", (status, errorClass, code) => {
    const googleError = convertStatusToGoogleError(
      status,
      PLACES_SERVICE_ERROR_CODES,
      MapsNetworkErrorEndpoint.GEOCODER_GEOCODE,
      GEOCODER_ERROR_CODES,
    );

    expect(googleError.constructor).toBe(errorClass);
    expect(googleError.code).toStrictEqual(code);
    expect(googleError.status).toStrictEqual(code);
    expect(googleError.endpoint).toStrictEqual(MapsNetworkErrorEndpoint.GEOCODER_GEOCODE);
  });
});

describe("services reject with Google errors", () => {
  const mockedSend = jest.fn();
  const placesClient = { send: mockedSend } as unknown as GeoPlacesClient;
  const routesClient = { send: mockedSend } as unknown as GeoRoutesClient;

  beforeAll(() => {
    MigrationPlace._client = placesClient;
    MigrationAutocompleteSuggestion._client = placesClient;
    MigrationRoute._client = routesClient;
    MigrationRouteMatrix._client = routesClient;
  });

  function expectGoogleError(error, errorClass, code: string, endpoint: MapsNetworkErrorEndpoint) {
    expect(error).toBeInstanceOf(errorClass);
    expect(error.constructor).toBe(errorClass);
    expect(error.code).toStrictEqual(code);
    expect(error.endpoint).toStrictEqual(endpoint);
    expect(error.status).toStrictEqual(code);
  }

  test("Route.computeRoutes", async () => {
    mockedSend.mockRejectedValueOnce(throttlingError);

    const error = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 1, lng: 1 },
      fields: ["*"],
    }).catch((e) => e);

    expectGoogleError(
      error,
      MigrationMapsRequestError,
      "RESOURCE_EXHAUSTED",
      MapsNetworkErrorEndpoint.DIRECTIONS_ROUTE,
    );
  });

  test("RouteMatrix.computeRouteMatrix", async () => {
    mockedSend.mockRejectedValueOnce(validationError);

    const error = await MigrationRouteMatrix.computeRouteMatrix({
      origins: [{ lat: 0, lng: 0 }],
      destinations: [{ lat: 1, lng: 1 }],
      fields: ["*"],
    }).catch((e) => e);

    expectGoogleError(error, MigrationMapsRequestError, "INVALID_ARGUMENT", MapsNetworkErrorEndpoint.DISTANCE_MATRIX);
  });

  test("AutocompleteSuggestion.fetchAutocompleteSuggestions", async () => {
    mockedSend.mockRejectedValueOnce(accessDeniedError);

    const error = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({ input: "cool" }).catch((e) => e);

    expectGoogleError(
      error,
      MigrationMapsRequestError,
      "PERMISSION_DENIED",
      MapsNetworkErrorEndpoint.PLACES_AUTOCOMPLETE,
    );
  });

  test("Place.fetchFields", async () => {
    mockedSend.mockRejectedValueOnce(unmodeledError("ResourceNotFoundException", 404, "client"));

    const error = await new MigrationPlace({ id: "unknown" }).fetchFields({ fields: ["*"] }).catch((e) => e);

    expectGoogleError(error, MigrationMapsRequestError, "NOT_FOUND", MapsNetworkErrorEndpoint.PLACES_GET_PLACE);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  test("Place.searchByText", async () => {
    mockedSend.mockRejectedValueOnce(internalServerError);

    const error = await MigrationPlace.searchByText({ textQuery: "cool", fields: ["*"] }).catch((e) => e);

    expectGoogleError(error, MigrationMapsServerError, "INTERNAL", MapsNetworkErrorEndpoint.PLACES_SEARCH_TEXT);
  });

  test("Place.searchNearby", async () => {
    mockedSend.mockRejectedValueOnce(failedFetchError());

    const error = await MigrationPlace.searchNearby({
      locationRestriction: { center: { lat: 0, lng: 0 }, radius: 100 },
      fields: ["*"],
    }).catch((e) => e);

    expectGoogleError(error, MigrationMapsNetworkError, "UNAVAILABLE", MapsNetworkErrorEndpoint.PLACES_NEARBY_SEARCH);
  });

  test("DirectionsService.route", async () => {
    const directionsService = new MigrationDirectionsService();
    directionsService._client = routesClient;
    mockedSend.mockRejectedValueOnce(accessDeniedError);

    const error = await directionsService
      .route({ origin: { lat: 0, lng: 0 }, destination: { lat: 1, lng: 1 }, travelMode: TravelMode.DRIVING })
      .catch((e) => e);

    expectGoogleError(
      error,
      MigrationMapsRequestError,
      DirectionsStatus.REQUEST_DENIED,
      MapsNetworkErrorEndpoint.DIRECTIONS_ROUTE,
    );
  });

  test("DistanceMatrixService.getDistanceMatrix", async () => {
    const distanceMatrixService = new MigrationDistanceMatrixService();
    distanceMatrixService._client = routesClient;
    mockedSend.mockRejectedValueOnce(throttlingError);

    const error = await distanceMatrixService
      .getDistanceMatrix({
        origins: [{ lat: 0, lng: 0 }],
        destinations: [{ lat: 1, lng: 1 }],
        travelMode: TravelMode.DRIVING,
      })
      .catch((e) => e);

    expectGoogleError(
      error,
      MigrationMapsRequestError,
      DistanceMatrixStatus.OVER_QUERY_LIMIT,
      MapsNetworkErrorEndpoint.DISTANCE_MATRIX,
    );
  });

  test("Geocoder.geocode passes the status to the callback and rejects with the error", async () => {
    const geocoder = new MigrationGeocoder();
    geocoder._client = placesClient;
    mockedSend.mockRejectedValueOnce(validationError);
    const callback = jest.fn();

    const error = await geocoder.geocode({ address: "cool" }, callback).catch((e) => e);

    expect(callback).toHaveBeenCalledWith(null, GeocoderStatus.INVALID_REQUEST);
    expectGoogleError(
      error,
      MigrationMapsRequestError,
      GeocoderStatus.INVALID_REQUEST,
      MapsNetworkErrorEndpoint.GEOCODER_GEOCODE,
    );
  });

  test("Geocoder.geocode with a placeId converts the PlacesService status", async () => {
    const placesService = new MigrationPlacesService();
    placesService._client = placesClient;
    const geocoder = new MigrationGeocoder();
    geocoder._placesService = placesService;
    mockedSend.mockRejectedValueOnce(unmodeledError("ResourceNotFoundException", 404, "client"));

    const error = await geocoder.geocode({ placeId: "unknown" }).catch((e) => e);

    expectGoogleError(
      error,
      MigrationMapsRequestError,
      GeocoderStatus.ZERO_RESULTS,
      MapsNetworkErrorEndpoint.GEOCODER_GEOCODE,
    );
  });

  test("PlacesService callbacks get the converted status", (done) => {
    const placesService = new MigrationPlacesService();
    placesService._client = placesClient;
    mockedSend.mockRejectedValueOnce(accessDeniedError);

    placesService.getDetails({ placeId: "test" }, (result, status) => {
      expect(result).toBeNull();
      expect(status).toStrictEqual(PlacesServiceStatus.REQUEST_DENIED);
      done();
    });
  });

  test("AutocompleteService.getPlacePredictions passes the status to the callback and rejects with the error", async () => {
    const autocompleteService = new MigrationAutocompleteService();
    autocompleteService._client = placesClient;
    mockedSend.mockRejectedValueOnce(throttlingError);
    const callback = jest.fn();

    const error = await autocompleteService.getPlacePredictions({ input: "cool" }, callback).catch((e) => e);

    expect(callback).toHaveBeenCalledWith([], PlacesServiceStatus.OVER_QUERY_LIMIT);
    expectGoogleError(
      error,
      MigrationMapsRequestError,
      PlacesServiceStatus.OVER_QUERY_LIMIT,
      MapsNetworkErrorEndpoint.PLACES_AUTOCOMPLETE,
    );
  });
});

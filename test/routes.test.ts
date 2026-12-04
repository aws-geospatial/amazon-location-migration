// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  CalculateRouteMatrixCommand,
  CalculateRoutesCommand,
  GeoRoutesClient,
  OptimizeWaypointsCommand,
  RouteLeg,
  RouteVehicleTravelStepType,
} from "@aws-sdk/client-geo-routes";

import {
  groupAmazonLegs,
  getRouteManeuver,
  MigrationDirectionalLocation,
  MigrationRoute,
  MigrationRouteMatrix,
  MigrationRouteMatrixItemError,
  RouteMatrixItemCondition,
  RoutingPreference,
  TravelMode,
  TWO_WHEELER_TRAVEL_MODE,
  UnitSystem,
} from "../src/directions";
import { isRouteWaypoint } from "../src/directions/route_helpers";
import { MigrationLatLng, MigrationLatLngAltitude, PlacesServiceStatus } from "../src/common";
import { MigrationMarker, MigrationPolyline } from "../src/maps";
import { MigrationPlace, MigrationPlacesService } from "../src/places";

const mockSetLngLat = jest.fn();
jest.mock("maplibre-gl", () => ({
  ...jest.requireActual("maplibre-gl"),
  Marker: jest.fn().mockImplementation(() => {
    return {
      _element: document.createElement("div"),
      setLngLat: mockSetLngLat,
      addTo: jest.fn(),
      remove: jest.fn(),
    };
  }),
}));

const mockedRoutesClientSend = jest.fn();
jest.mock("@aws-sdk/client-geo-routes", () => ({
  ...jest.requireActual("@aws-sdk/client-geo-routes"),
  GeoRoutesClient: jest.fn().mockImplementation(() => {
    return {
      send: mockedRoutesClientSend,
    };
  }),
}));

// Fake places service, since the routes classes only use it to geocode string/Place inputs
const austinLocation = new MigrationLatLng(30.2672, -97.7431);
const mockFindPlaceFromQuery = jest.fn((request, callback) => {
  if (request.query === "INVALID") {
    callback([], PlacesServiceStatus.ZERO_RESULTS);
  } else {
    callback(
      [
        {
          geometry: { location: austinLocation },
          place_id: "AUSTIN_PLACE_ID",
          types: ["locality"],
          formatted_address: "Austin, TX, USA",
        },
      ],
      PlacesServiceStatus.OK,
    );
  }
});
const mockGetDetails = jest.fn((request, callback) => {
  callback(
    {
      geometry: { location: new MigrationLatLng(1, 2) },
      place_id: request.placeId,
      types: ["point_of_interest"],
      formatted_address: "Some place",
    },
    PlacesServiceStatus.OK,
  );
});
const fakePlacesService = {
  findPlaceFromQuery: mockFindPlaceFromQuery,
  getDetails: mockGetDetails,
} as unknown as MigrationPlacesService;

MigrationRoute._client = new GeoRoutesClient();
MigrationRoute._placesService = fakePlacesService;
MigrationRouteMatrix._client = new GeoRoutesClient();
MigrationRouteMatrix._placesService = fakePlacesService;

// A simple vehicle leg from (lng 0, lat 0) to (lng 2, lat 2) with two travel steps
const makeVehicleLeg = (startLng: number, endLng: number, waypointIndex?: number) => ({
  Geometry: {
    LineString: [
      [startLng, 0],
      [(startLng + endLng) / 2, 1],
      [endLng, 2],
    ],
  },
  TravelMode: "Car",
  Type: "Vehicle",
  VehicleLegDetails: {
    Departure: { Place: { Position: [startLng, 0] } },
    Arrival: { Place: { Position: [endLng, 2], WaypointIndex: waypointIndex } },
    Summary: { Overview: { Distance: 1000, Duration: 100, TypicalDuration: 150 } },
    TravelSteps: [
      { Type: "Depart", Distance: 500, Duration: 50, GeometryOffset: 0, Instruction: "Head north" },
      {
        Type: "Turn",
        Distance: 500,
        Duration: 50,
        GeometryOffset: 1,
        Instruction: "Turn left",
        TurnStepDetails: { SteeringDirection: "Left" },
      },
    ],
  },
});

const makeRoutesResponse = (legs, routeCount = 1) => ({
  Routes: Array.from({ length: routeCount }, () => ({
    Legs: legs,
    MajorRoadLabels: [{ RoadName: { Value: "Main St" } }, { RoadName: { Value: "Broadway" } }],
    Summary: { Distance: legs.length * 1000, Duration: legs.length * 100 },
  })),
});

beforeEach(() => {
  jest.clearAllMocks();
  mockedRoutesClientSend.mockImplementation((command) => {
    if (command instanceof CalculateRoutesCommand) {
      return Promise.resolve(makeRoutesResponse([makeVehicleLeg(0, 2)]));
    }
    return Promise.reject(new Error("Unexpected command"));
  });
});

jest.spyOn(console, "warn").mockImplementation(() => {});

describe("MigrationLatLngAltitude", () => {
  test("exposes lat, lng, and altitude as properties", () => {
    const point = new MigrationLatLngAltitude({ lat: 1, lng: 2, altitude: 3 });
    expect(point.lat).toStrictEqual(1);
    expect(point.lng).toStrictEqual(2);
    expect(point.altitude).toStrictEqual(3);
    expect(point.toJSON()).toStrictEqual({ lat: 1, lng: 2, altitude: 3 });
  });

  test("defaults altitude to 0 and accepts a LatLng", () => {
    const point = new MigrationLatLngAltitude(new MigrationLatLng(1, 2));
    expect(point.altitude).toStrictEqual(0);
    expect(point.equals(new MigrationLatLngAltitude({ lat: 1, lng: 2 }))).toStrictEqual(true);
    expect(point.equals(new MigrationLatLngAltitude({ lat: 1, lng: 3 }))).toStrictEqual(false);
    expect(point.equals(null)).toStrictEqual(false);
  });

  test("clamps latitude and wraps longitude like LatLng", () => {
    const point = new MigrationLatLngAltitude({ lat: 100, lng: 190 });
    expect(point.lat).toStrictEqual(90);
    expect(point.lng).toStrictEqual(-170);
  });

  test("DirectionalLocation includes the heading", () => {
    const location = new MigrationDirectionalLocation({ lat: 1, lng: 2, heading: 90 });
    expect(location.heading).toStrictEqual(90);
    expect(location.toJSON()).toStrictEqual({ lat: 1, lng: 2, altitude: 0, heading: 90 });
    expect(new MigrationDirectionalLocation({ lat: 1, lng: 2 }).toJSON()).toStrictEqual({
      lat: 1,
      lng: 2,
      altitude: 0,
    });
  });
});

describe("Route.computeRoutes", () => {
  test("rejects if fields is not specified", async () => {
    await expect(
      MigrationRoute.computeRoutes({ origin: { lat: 0, lng: 0 }, destination: { lat: 2, lng: 2 }, fields: [] }),
    ).rejects.toThrow("fields");
    expect(mockedRoutesClientSend).not.toHaveBeenCalled();
  });

  test("computes a driving route with all fields", async () => {
    const { routes, geocodingResults } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: new MigrationLatLng(2, 2),
      fields: ["*"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input).toStrictEqual({
      Origin: [0, 0],
      Destination: [2, 2],
      LegGeometryFormat: "Simple",
      LegAdditionalFeatures: ["Summary", "TravelStepInstructions", "TypicalDuration"],
      TravelMode: "Car",
      Traffic: { Usage: "IgnoreTrafficData" },
      InstructionsMeasurementSystem: "Metric",
    });

    expect(geocodingResults).toBeUndefined();
    expect(routes.length).toStrictEqual(1);
    const route = routes[0];
    expect(route).toBeInstanceOf(MigrationRoute);
    expect(route.distanceMeters).toStrictEqual(1000);
    expect(route.durationMillis).toStrictEqual(100000);
    expect(route.staticDurationMillis).toStrictEqual(100000);
    expect(route.description).toStrictEqual("Main St and Broadway");
    expect(route.routeLabels).toStrictEqual(["DEFAULT_ROUTE"]);
    expect(route.warnings).toStrictEqual([]);
    expect(route.optimizedIntermediateWaypointIndices).toStrictEqual([]);
    expect(route.localizedValues).toStrictEqual({ distance: "1.0 km", duration: "2 mins", staticDuration: "2 mins" });
    expect(route.path.map((point) => point.toJSON())).toStrictEqual([
      { lat: 0, lng: 0, altitude: 0 },
      { lat: 1, lng: 1, altitude: 0 },
      { lat: 2, lng: 2, altitude: 0 },
    ]);
    expect(route.viewport.toJSON()).toStrictEqual({ north: 2, east: 2, south: 0, west: 0 });

    expect(route.legs.length).toStrictEqual(1);
    const leg = route.legs[0];
    expect(leg.distanceMeters).toStrictEqual(1000);
    expect(leg.durationMillis).toStrictEqual(100000);
    expect(leg.staticDurationMillis).toStrictEqual(100000);
    expect(leg.startLocation.toJSON()).toStrictEqual({ lat: 0, lng: 0, altitude: 0 });
    expect(leg.endLocation.toJSON()).toStrictEqual({ lat: 2, lng: 2, altitude: 0 });
    expect(leg.path.length).toStrictEqual(3);
    expect(leg.stepsOverview).toBeUndefined();
    expect(leg.steps.length).toStrictEqual(2);
    expect(leg.steps[0].maneuver).toStrictEqual("DEPART");
    expect(leg.steps[0].instructions).toStrictEqual("Head north");
    expect(leg.steps[0].travelMode).toStrictEqual("DRIVING");
    expect(leg.steps[0].path.length).toStrictEqual(2);
    expect(leg.steps[1].maneuver).toStrictEqual("TURN_LEFT");
    expect(leg.steps[1].distanceMeters).toStrictEqual(500);
    expect(leg.steps[1].staticDurationMillis).toStrictEqual(50000);
    expect(leg.steps[1].localizedValues).toStrictEqual({ distance: "500 m", staticDuration: "1 min" });
    expect(leg.steps[1].startLocation.toJSON()).toStrictEqual({ lat: 1, lng: 1, altitude: 0 });
    expect(leg.steps[1].endLocation.toJSON()).toStrictEqual({ lat: 2, lng: 2, altitude: 0 });
  });

  test("only returns the requested fields", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["durationMillis", "distanceMeters", "legs.steps.instructions"],
    });

    const route = routes[0];
    expect(route.durationMillis).toStrictEqual(100000);
    expect(route.distanceMeters).toStrictEqual(1000);
    expect(route.legs.length).toStrictEqual(1);
    expect(route.path).toBeUndefined();
    expect(route.viewport).toBeUndefined();
    expect(route.description).toBeUndefined();
  });

  test("geocodes string origins/destinations and returns geocoding results", async () => {
    const { geocodingResults } = await MigrationRoute.computeRoutes({
      origin: "Austin, TX",
      destination: "places/SOME_PLACE_ID",
      intermediates: [{ location: "Austin, TX" }, { location: { lat: 1, lng: 1 } }],
      fields: ["path"],
    });

    expect(mockFindPlaceFromQuery).toHaveBeenCalledTimes(2);
    expect(mockGetDetails).toHaveBeenCalledTimes(1);
    expect(mockGetDetails.mock.calls[0][0].placeId).toStrictEqual("SOME_PLACE_ID");

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.Origin).toStrictEqual([austinLocation.lng(), austinLocation.lat()]);
    expect(input.Destination).toStrictEqual([2, 1]);
    // Austin is in the US, so the units are inferred as imperial
    expect(input.InstructionsMeasurementSystem).toStrictEqual("Imperial");

    expect(geocodingResults).toStrictEqual({
      origin: { partialMatch: false, placeId: "AUSTIN_PLACE_ID", types: ["locality"] },
      destination: { partialMatch: false, placeId: "SOME_PLACE_ID", types: ["point_of_interest"] },
      intermediates: [
        { partialMatch: false, placeId: "AUSTIN_PLACE_ID", types: ["locality"], intermediateWaypointRequestIndex: 0 },
      ],
    });
  });

  test("accepts Place objects with and without a location", async () => {
    const placeWithLocation = new MigrationPlace({ id: "WITH_LOCATION" });
    placeWithLocation.location = new MigrationLatLng(5, 6);
    const placeWithoutLocation = new MigrationPlace({ id: "WITHOUT_LOCATION" });

    await MigrationRoute.computeRoutes({
      origin: placeWithLocation,
      destination: { location: placeWithoutLocation },
      fields: ["path"],
    });

    expect(mockGetDetails).toHaveBeenCalledTimes(1);
    expect(mockGetDetails.mock.calls[0][0].placeId).toStrictEqual("WITHOUT_LOCATION");
    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.Origin).toStrictEqual([6, 5]);
    expect(input.Destination).toStrictEqual([2, 1]);
  });

  test("rejects if a location can't be found", async () => {
    await expect(
      MigrationRoute.computeRoutes({ origin: "INVALID", destination: { lat: 2, lng: 2 }, fields: ["*"] }),
    ).rejects.toThrow("Unable to find a location");
    expect(mockedRoutesClientSend).not.toHaveBeenCalled();
  });

  test("passes request options through to CalculateRoutes", async () => {
    const departureTime = new Date("2026-12-04T10:00:00Z");
    const arrivalTime = new Date("2026-12-04T12:00:00Z");
    await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0, heading: 90 },
      destination: { location: { lat: 2, lng: 2, heading: 180 } },
      fields: ["*"],
      computeAlternativeRoutes: true,
      departureTime,
      arrivalTime,
      language: "es",
      routeModifiers: { avoidTolls: true, avoidHighways: true, avoidFerries: true },
      routingPreference: RoutingPreference.TRAFFIC_AWARE,
      units: UnitSystem.IMPERIAL,
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.OriginOptions).toStrictEqual({ Heading: 90 });
    expect(input.DestinationOptions).toStrictEqual({ Heading: 180 });
    expect(input.MaxAlternatives).toStrictEqual(2);
    expect(input.DepartureTime).toStrictEqual(departureTime.toISOString());
    expect(input.ArrivalTime).toStrictEqual(arrivalTime.toISOString());
    expect(input.Languages).toStrictEqual(["es"]);
    expect(input.Avoid).toStrictEqual({
      TollRoads: true,
      TollTransponders: true,
      Ferries: true,
      ControlledAccessHighways: true,
    });
    expect(input.Traffic).toStrictEqual({ Usage: "UseTrafficData" });
    expect(input.InstructionsMeasurementSystem).toStrictEqual("Imperial");
  });

  test("uses typical duration for the static duration when traffic aware", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["*"],
      routingPreference: RoutingPreference.TRAFFIC_AWARE_OPTIMAL,
    });

    expect(routes[0].durationMillis).toStrictEqual(100000);
    expect(routes[0].staticDurationMillis).toStrictEqual(150000);
    expect(routes[0].legs[0].staticDurationMillis).toStrictEqual(150000);
  });

  test("labels alternative routes", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce(makeRoutesResponse([makeVehicleLeg(0, 2)], 3));
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["routeLabels"],
      computeAlternativeRoutes: true,
    });

    expect(routes.map((route) => route.routeLabels)).toStrictEqual([
      ["DEFAULT_ROUTE"],
      ["DEFAULT_ROUTE_ALTERNATE"],
      ["DEFAULT_ROUTE_ALTERNATE"],
    ]);
  });

  test("doesn't request alternatives when there are intermediates", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce(makeRoutesResponse([makeVehicleLeg(0, 2), makeVehicleLeg(2, 4)]));
    await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 4 },
      intermediates: [{ location: { lat: 2, lng: 2 } }],
      computeAlternativeRoutes: true,
      fields: ["*"],
    });

    expect(mockedRoutesClientSend.mock.calls[0][0].input.MaxAlternatives).toBeUndefined();
  });

  test.each([
    [TravelMode.WALKING, "Pedestrian", undefined],
    [TWO_WHEELER_TRAVEL_MODE, "Scooter", { Usage: "IgnoreTrafficData" }],
    [TravelMode.TRANSIT, "Transit", undefined],
  ])("maps travel mode %s", async (travelMode, amazonTravelMode, traffic) => {
    await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      travelMode,
      fields: ["path"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.TravelMode).toStrictEqual(amazonTravelMode);
    expect(input.Traffic).toStrictEqual(traffic);
  });

  test("rejects unsupported travel modes", async () => {
    await expect(
      MigrationRoute.computeRoutes({
        origin: { lat: 0, lng: 0 },
        destination: { lat: 2, lng: 2 },
        travelMode: TravelMode.BICYCLING,
        fields: ["*"],
      }),
    ).rejects.toThrow("BICYCLING");
  });

  test("sends intermediate waypoints and groups legs by non-via waypoints", async () => {
    // A via waypoint doesn't add a leg on Google, but Amazon Location still splits legs at it in this mock.
    // Only the leg that arrives at the stopover has a WaypointIndex.
    mockedRoutesClientSend.mockResolvedValueOnce(
      makeRoutesResponse([makeVehicleLeg(0, 1), makeVehicleLeg(1, 2, 1), makeVehicleLeg(2, 3)]),
    );
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 3 },
      intermediates: [{ location: { lat: 2, lng: 1 }, via: true }, { location: { lat: 2, lng: 2, heading: 45 } }],
      fields: ["legs"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.Waypoints).toStrictEqual([
      { Position: [1, 2], PassThrough: true },
      { Position: [2, 2], PassThrough: false, Heading: 45 },
    ]);

    const legs = routes[0].legs;
    expect(legs.length).toStrictEqual(2);
    expect(legs[0].distanceMeters).toStrictEqual(2000);
    expect(legs[0].steps.length).toStrictEqual(4);
    expect(legs[1].distanceMeters).toStrictEqual(1000);
  });

  test("optimizes the intermediate waypoint order", async () => {
    mockedRoutesClientSend.mockImplementation((command) => {
      if (command instanceof OptimizeWaypointsCommand) {
        return Promise.resolve({
          OptimizedWaypoints: [
            { Id: "Origin", Position: [0, 0] },
            { Id: "1", Position: [2, 2] },
            { Id: "0", Position: [1, 1] },
            { Id: "Destination", Position: [3, 3] },
          ],
        });
      }
      return Promise.resolve(makeRoutesResponse([makeVehicleLeg(0, 1), makeVehicleLeg(1, 2), makeVehicleLeg(2, 3)]));
    });

    const departureTime = new Date("2026-12-04T10:00:00Z");
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 3, lng: 3 },
      intermediates: [{ location: { lat: 1, lng: 1 } }, { location: { lat: 2, lng: 2 } }],
      optimizeWaypointOrder: true,
      routeModifiers: { avoidTolls: true },
      departureTime,
      travelMode: TravelMode.DRIVING,
      fields: ["optimizedIntermediateWaypointIndices", "legs"],
    });

    const optimizeInput = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(optimizeInput).toStrictEqual({
      Origin: [0, 0],
      Destination: [3, 3],
      Waypoints: [
        { Position: [1, 1], Id: "0" },
        { Position: [2, 2], Id: "1" },
      ],
      TravelMode: "Car",
      Avoid: { TollRoads: true },
      DepartureTime: departureTime.toISOString(),
    });

    const routesInput = mockedRoutesClientSend.mock.calls[1][0].input;
    expect(routesInput.Waypoints).toStrictEqual([
      { Position: [2, 2], PassThrough: false },
      { Position: [1, 1], PassThrough: false },
    ]);
    expect(routes[0].optimizedIntermediateWaypointIndices).toStrictEqual([1, 0]);
    expect(routes[0].legs.length).toStrictEqual(3);
  });

  test("rejects optimizing waypoints when there is a via waypoint", async () => {
    await expect(
      MigrationRoute.computeRoutes({
        origin: { lat: 0, lng: 0 },
        destination: { lat: 3, lng: 3 },
        intermediates: [{ location: { lat: 1, lng: 1 }, via: true }],
        optimizeWaypointOrder: true,
        fields: ["*"],
      }),
    ).rejects.toThrow("via");
  });

  test("rejects when the Amazon Location request fails", async () => {
    mockedRoutesClientSend.mockRejectedValueOnce(new Error("Service error"));
    await expect(
      MigrationRoute.computeRoutes({ origin: { lat: 0, lng: 0 }, destination: { lat: 2, lng: 2 }, fields: ["*"] }),
    ).rejects.toThrow("Service error");
  });

  test("converts ferry legs into a single ferry step in the same Google leg", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce({
      Routes: [
        {
          Legs: [
            makeVehicleLeg(0, 1),
            {
              Geometry: {
                LineString: [
                  [1, 2],
                  [1.5, 2],
                ],
              },
              TravelMode: "Ferry",
              Type: "Ferry",
              FerryLegDetails: {
                Departure: { Place: { Position: [1, 2] } },
                Arrival: { Place: { Position: [1.5, 2] } },
                Summary: { Overview: { Distance: 300, Duration: 600 } },
                TravelSteps: [{ Type: "Depart", Duration: 600, Instruction: "Take the ferry" }],
              },
            },
            makeVehicleLeg(1.5, 3, 1),
            makeVehicleLeg(3, 4),
          ],
          MajorRoadLabels: [],
        },
      ],
    });

    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 4 },
      intermediates: [{ location: { lat: 2, lng: 3 } }],
      fields: ["*"],
    });

    const route = routes[0];
    expect(route.description).toStrictEqual("");
    // No route Summary in the response, so the totals come from the legs
    expect(route.distanceMeters).toStrictEqual(3300);
    expect(route.durationMillis).toStrictEqual(900000);
    expect(route.legs.length).toStrictEqual(2);
    const ferryStep = route.legs[0].steps[2];
    expect(ferryStep.maneuver).toStrictEqual("FERRY");
    expect(ferryStep.instructions).toStrictEqual("Take the ferry");
    expect(ferryStep.distanceMeters).toStrictEqual(300);
    expect(ferryStep.staticDurationMillis).toStrictEqual(600000);
    expect(route.legs[0].steps.length).toStrictEqual(5);
  });

  test("converts transit routes into a single leg with transit steps", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce({
      Routes: [
        {
          Legs: [
            {
              Geometry: {
                LineString: [
                  [0, 0],
                  [0, 1],
                ],
              },
              TravelMode: "Pedestrian",
              Type: "Pedestrian",
              PedestrianLegDetails: {
                Departure: { Place: { Position: [0, 0] } },
                Arrival: { Place: { Position: [0, 1] } },
                Summary: { Overview: { Distance: 100, Duration: 60 } },
                TravelSteps: [{ Type: "Depart", Distance: 100, Duration: 60, GeometryOffset: 0 }],
              },
            },
            {
              Geometry: {
                LineString: [
                  [0, 1],
                  [0, 5],
                ],
              },
              TravelMode: "Transit",
              Type: "Transit",
              TransitLegDetails: {
                Departure: { Place: { Name: "First St", Position: [0, 1] }, Time: "2026-12-04T10:00:00Z" },
                Arrival: { Place: { Name: "Fifth St", Position: [0, 5] }, Time: "2026-12-04T10:20:00Z" },
                Agency: { Name: "Metro", Url: "https://metro.example.com" },
                IntermediateStops: [{}, {}],
                Summary: { Overview: { Distance: 4000, Duration: 1200 } },
                Transport: { Mode: "Bus", RouteName: "10", LongRouteName: "Line 10", Headsign: "Downtown" },
              },
            },
          ],
          MajorRoadLabels: [],
        },
      ],
    });

    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 5, lng: 0 },
      travelMode: TravelMode.TRANSIT,
      fields: ["legs", "description"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.LegAdditionalFeatures).toStrictEqual(["Summary"]);

    const route = routes[0];
    expect(route.description).toStrictEqual("10");
    expect(route.legs.length).toStrictEqual(1);
    const leg = route.legs[0];
    expect(leg.distanceMeters).toStrictEqual(4100);
    expect(leg.steps.length).toStrictEqual(2);
    expect(leg.steps[0].travelMode).toStrictEqual("WALKING");
    const transitStep = leg.steps[1];
    expect(transitStep.travelMode).toStrictEqual("TRANSIT");
    expect(transitStep.instructions).toStrictEqual("Bus 10 towards Downtown");
    expect(transitStep.transitDetails.headsign).toStrictEqual("Downtown");
    expect(transitStep.transitDetails.stopCount).toStrictEqual(3);
    expect(transitStep.transitDetails.departureStop.name).toStrictEqual("First St");
    expect(transitStep.transitDetails.arrivalStop.location.toJSON()).toStrictEqual({ lat: 5, lng: 0, altitude: 0 });
    expect(transitStep.transitDetails.departureTime).toStrictEqual(new Date("2026-12-04T10:00:00Z"));
    expect(transitStep.transitDetails.arrivalTime).toStrictEqual(new Date("2026-12-04T10:20:00Z"));
    expect(transitStep.transitDetails.transitLine).toStrictEqual({
      agencies: [{ name: "Metro", url: "https://metro.example.com" }],
      color: undefined,
      name: "Line 10",
      shortName: "10",
      textColor: undefined,
      vehicle: { name: "Bus" },
    });
    expect(leg.stepsOverview.multiModalSegments).toStrictEqual([
      { instructions: undefined, maneuver: "DEPART", stepStartIndex: 0, stepEndIndex: 0, travelMode: "WALKING" },
      {
        instructions: "Bus 10 towards Downtown",
        maneuver: undefined,
        stepStartIndex: 1,
        stepEndIndex: 1,
        travelMode: "TRANSIT",
      },
    ]);
  });

  test("handles transit legs with sparse details", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce({
      Routes: [
        {
          Legs: [
            {
              TravelMode: "Pedestrian",
              Type: "Pedestrian",
              PedestrianLegDetails: {
                TravelSteps: [
                  { Type: "Depart", Duration: 30 },
                  { Type: "Continue", Duration: 30 },
                ],
              },
            },
            {
              TravelMode: "Pedestrian",
              Type: "Pedestrian",
              PedestrianLegDetails: {},
            },
            {
              TravelMode: "Transit",
              Type: "Transit",
              TransitLegDetails: {},
            },
            {
              TravelMode: "Transit",
              Type: "Transit",
              TransitLegDetails: {
                Transport: { RouteName: "7" },
                Summary: { Overview: { Distance: 1000, Duration: 300 } },
              },
            },
            {
              TravelMode: "Car",
              Type: "Vehicle",
            },
          ],
          MajorRoadLabels: [],
        },
      ],
    });

    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 5, lng: 0 },
      travelMode: TravelMode.TRANSIT,
      fields: ["legs"],
    });

    const leg = routes[0].legs[0];
    expect(leg.distanceMeters).toStrictEqual(1000);
    expect(leg.durationMillis).toStrictEqual(300000);
    expect(leg.startLocation).toBeUndefined();
    expect(leg.endLocation).toBeUndefined();
    expect(leg.path).toStrictEqual([]);

    // The two walking steps from the first leg share one walking segment
    expect(leg.steps.map((step) => step.travelMode)).toStrictEqual([
      "WALKING",
      "WALKING",
      "TRANSIT",
      "TRANSIT",
      undefined,
    ]);
    expect(leg.steps[0].distanceMeters).toStrictEqual(0);
    expect(leg.steps[0].path).toStrictEqual([]);

    const emptyTransitStep = leg.steps[2];
    expect(emptyTransitStep.instructions).toStrictEqual("Transit");
    expect(emptyTransitStep.distanceMeters).toStrictEqual(0);
    expect(emptyTransitStep.transitDetails).toStrictEqual({
      arrivalStop: { name: undefined, location: undefined },
      arrivalTime: undefined,
      departureStop: { name: undefined, location: undefined },
      departureTime: undefined,
      headsign: undefined,
      stopCount: 1,
      transitLine: {
        agencies: [],
        color: undefined,
        name: undefined,
        shortName: undefined,
        textColor: undefined,
        vehicle: { name: undefined },
      },
    });
    expect(leg.steps[3].instructions).toStrictEqual("Transit 7");
    expect(leg.steps[3].transitDetails.transitLine.name).toStrictEqual("7");

    expect(leg.stepsOverview.multiModalSegments.map((segment) => segment.stepEndIndex)).toStrictEqual([1, 3, 4]);
  });

  test("handles vehicle and ferry legs with sparse details", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce({
      Routes: [
        {
          Legs: [
            {
              Geometry: {
                LineString: [
                  [0, 0],
                  [0, 1],
                  [0, 2],
                ],
              },
              TravelMode: "Car",
              Type: "Vehicle",
              VehicleLegDetails: {
                TravelSteps: [
                  { Type: "Depart", Duration: 10 },
                  { Type: "Continue", Duration: 10 },
                ],
              },
            },
            {
              TravelMode: "Car",
              Type: "Vehicle",
              VehicleLegDetails: {},
            },
            {
              TravelMode: "Ferry",
              Type: "Ferry",
              FerryLegDetails: {},
            },
          ],
          MajorRoadLabels: [],
        },
      ],
    });

    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 0 },
      fields: ["legs"],
    });

    const leg = routes[0].legs[0];
    expect(leg.distanceMeters).toStrictEqual(0);
    expect(leg.steps.length).toStrictEqual(3);
    expect(leg.steps[0].distanceMeters).toStrictEqual(0);
    // Steps without a geometry offset span the whole leg geometry
    expect(leg.steps[0].path.length).toStrictEqual(3);
    expect(leg.steps[1].startLocation.toJSON()).toStrictEqual({ lat: 0, lng: 0, altitude: 0 });
    const ferryStep = leg.steps[2];
    expect(ferryStep.maneuver).toStrictEqual("FERRY");
    expect(ferryStep.instructions).toBeUndefined();
    expect(leg.stepsOverview).toBeUndefined();
  });
});

describe("Route.createPolylines", () => {
  test("creates a single polyline for the route path", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["path"],
    });

    const polylines = routes[0].createPolylines();
    expect(polylines.length).toStrictEqual(1);
    expect(polylines[0]).toBeInstanceOf(MigrationPolyline);
    expect(polylines[0].path.map((latLng) => latLng.toJSON())).toStrictEqual([
      { lat: 0, lng: 0 },
      { lat: 1, lng: 1 },
      { lat: 2, lng: 2 },
    ]);
    expect(polylines[0].strokeColor).toStrictEqual("#1A73E8");
    expect(polylines[0].strokeWeight).toStrictEqual(6);
  });

  test("works with only legs requested and accepts polyline options", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["legs"],
    });

    const polylines = routes[0].createPolylines({ polylineOptions: { strokeColor: "red" } });
    expect(polylines[0].strokeColor).toStrictEqual("red");
    expect(polylines[0].strokeWeight).toStrictEqual(6);
  });

  test("accepts a polyline options function", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      travelMode: TravelMode.WALKING,
      fields: ["path"],
    });

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const optionsFunction = jest.fn((defaultOptions, details) => ({ ...defaultOptions, strokeWeight: 2 }));
    const polylines = routes[0].createPolylines({ polylineOptions: optionsFunction });
    expect(optionsFunction.mock.calls[0][1]).toStrictEqual({ travelMode: "WALKING" });
    expect(polylines[0].strokeWeight).toStrictEqual(2);
  });

  test("returns no polylines if neither path nor legs were requested", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["durationMillis"],
    });

    expect(routes[0].createPolylines()).toStrictEqual([]);
  });
});

describe("Route.createWaypointAdvancedMarkers", () => {
  test("creates lettered markers for each waypoint when legs are requested", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce(makeRoutesResponse([makeVehicleLeg(0, 1), makeVehicleLeg(1, 2)]));
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      intermediates: [{ location: { lat: 2, lng: 1 } }],
      fields: ["legs"],
    });

    const markers = await routes[0].createWaypointAdvancedMarkers();
    expect(markers.length).toStrictEqual(3);
    markers.forEach((marker) => expect(marker).toBeInstanceOf(MigrationMarker));
    expect(mockSetLngLat.mock.calls.map((call) => call[0])).toStrictEqual([
      [0, 0],
      [1, 0],
      [2, 2],
    ]);
  });

  test("creates origin and destination markers from the path and accepts an options function", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["path"],
    });

    const content = document.createElement("div");
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const optionsFunction = jest.fn((defaultOptions, details) => ({ ...defaultOptions, content }));
    const markers = await routes[0].createWaypointAdvancedMarkers(optionsFunction);
    expect(markers.length).toStrictEqual(2);
    expect(optionsFunction.mock.calls[0][1]).toStrictEqual({ index: 0, totalMarkers: 2, leg: undefined });
    expect(optionsFunction.mock.calls[1][0].title).toStrictEqual("B");
  });

  test("accepts an options object", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["path"],
    });

    const markers = await routes[0].createWaypointAdvancedMarkers({ title: "Stop" });
    expect(markers.length).toStrictEqual(2);
  });

  test("still creates origin and destination markers if neither path nor legs were requested", async () => {
    const { routes } = await MigrationRoute.computeRoutes({
      origin: { lat: 0, lng: 0 },
      destination: { lat: 2, lng: 2 },
      fields: ["durationMillis"],
    });

    expect((await routes[0].createWaypointAdvancedMarkers()).length).toStrictEqual(2);
  });
});

describe("route helpers", () => {
  test("getRouteManeuver converts maneuvers to the routes format", () => {
    expect(
      getRouteManeuver({
        Type: RouteVehicleTravelStepType.KEEP,
        Duration: 1,
        KeepStepDetails: { SteeringDirection: "Right", Intersection: [] },
      }),
    ).toStrictEqual("FORK_RIGHT");
    expect(
      getRouteManeuver({
        Type: RouteVehicleTravelStepType.TURN,
        Duration: 1,
        TurnStepDetails: { SteeringDirection: "Straight", Intersection: [] },
      }),
    ).toStrictEqual("STRAIGHT");
    expect(
      getRouteManeuver({
        Type: RouteVehicleTravelStepType.ROUNDABOUT_ENTER,
        Duration: 1,
        RoundaboutEnterStepDetails: { SteeringDirection: "Left", Intersection: [] },
      }),
    ).toStrictEqual("ROUNDABOUT_LEFT");
    expect(getRouteManeuver({ Type: RouteVehicleTravelStepType.ARRIVE, Duration: 1 })).toBeUndefined();
  });

  test("groupAmazonLegs", () => {
    expect(groupAmazonLegs([], 1)).toStrictEqual([]);
    const legA = makeVehicleLeg(0, 1) as unknown as RouteLeg;
    const legB = makeVehicleLeg(1, 2) as unknown as RouteLeg;
    expect(groupAmazonLegs([legA, legB], 1)).toStrictEqual([[legA, legB]]);
    expect(groupAmazonLegs([legA, legB], 2)).toStrictEqual([[legA], [legB]]);
  });

  test("groupAmazonLegs splits extra legs at the waypoints they arrive at", () => {
    const toFerry = { VehicleLegDetails: { Arrival: { Place: {} } } } as unknown as RouteLeg;
    const ferry = { FerryLegDetails: { Arrival: { Place: { WaypointIndex: 0 } } } } as unknown as RouteLeg;
    const noDetails = {} as unknown as RouteLeg;
    const last = { PedestrianLegDetails: {} } as unknown as RouteLeg;
    expect(groupAmazonLegs([toFerry, ferry, noDetails, last], 2)).toStrictEqual([
      [toFerry, ferry],
      [noDetails, last],
    ]);
  });

  test("isRouteWaypoint", () => {
    expect(isRouteWaypoint({ location: { lat: 1, lng: 2 } })).toStrictEqual(true);
    expect(isRouteWaypoint({ lat: 1, lng: 2 })).toStrictEqual(false);
    expect(isRouteWaypoint("Austin")).toStrictEqual(false);
    expect(isRouteWaypoint(new MigrationPlace({ id: "ID" }))).toStrictEqual(false);
    expect(isRouteWaypoint(null)).toStrictEqual(false);
  });
});

describe("RouteMatrix.computeRouteMatrix", () => {
  beforeEach(() => {
    mockedRoutesClientSend.mockImplementation((command) => {
      if (command instanceof CalculateRouteMatrixCommand) {
        return Promise.resolve({
          RouteMatrix: [
            [
              { Distance: 1500, Duration: 120 },
              { Distance: 0, Duration: 0, Error: "NoRoute" },
            ],
          ],
        });
      }
      return Promise.reject(new Error("Unexpected command"));
    });
  });

  test("rejects if fields is not specified", async () => {
    await expect(
      MigrationRouteMatrix.computeRouteMatrix({
        origins: [{ lat: 0, lng: 0 }],
        destinations: [{ lat: 1, lng: 1 }],
        fields: undefined,
      }),
    ).rejects.toThrow("fields");
  });

  test("clamps the padded routing boundary to valid coordinates", async () => {
    await MigrationRouteMatrix.computeRouteMatrix({
      origins: [{ lat: -90, lng: -180 }],
      destinations: [{ lat: 90, lng: 180 }],
      fields: ["durationMillis"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.RoutingBoundary.Geometry.BoundingBox).toStrictEqual([-180, -90, 180, 90]);
  });

  test("computes a route matrix with all fields", async () => {
    const { matrix } = await MigrationRouteMatrix.computeRouteMatrix({
      origins: [{ lat: 0, lng: 0 }],
      destinations: [new MigrationLatLng(1, 1), { location: { lat: 2, lng: 2 } }],
      fields: ["*"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input).toStrictEqual({
      Origins: [{ Position: [0, 0] }],
      Destinations: [{ Position: [1, 1] }, { Position: [2, 2] }],
      RoutingBoundary: {
        // Padded so that points on the edge aren't out of bounds once they are snapped to a road
        Geometry: { BoundingBox: [-0.01, -0.01, 2.01, 2.01] },
        Unbounded: false,
      },
      TravelMode: "Car",
      Traffic: { Usage: "IgnoreTrafficData" },
    });

    expect(matrix).toBeInstanceOf(MigrationRouteMatrix);
    expect(matrix.rows.length).toStrictEqual(1);
    const [found, notFound] = matrix.rows[0].items;
    expect(found.condition).toStrictEqual(RouteMatrixItemCondition.ROUTE_EXISTS);
    expect(found.distanceMeters).toStrictEqual(1500);
    expect(found.durationMillis).toStrictEqual(120000);
    expect(found.staticDurationMillis).toStrictEqual(120000);
    expect(found.localizedValues).toStrictEqual({ distance: "1.5 km", duration: "2 mins", staticDuration: "2 mins" });
    expect(found.error).toBeUndefined();

    expect(notFound.condition).toStrictEqual(RouteMatrixItemCondition.ROUTE_NOT_FOUND);
    expect(notFound.distanceMeters).toBeUndefined();
    expect(notFound.error).toBeInstanceOf(MigrationRouteMatrixItemError);
    expect(notFound.error.message).toStrictEqual("NoRoute");
  });

  test("only returns the requested fields", async () => {
    const { matrix } = await MigrationRouteMatrix.computeRouteMatrix({
      origins: [{ lat: 0, lng: 0 }],
      destinations: [{ lat: 1, lng: 1 }],
      fields: ["distanceMeters", "rows.items.condition"],
    });

    const item = matrix.rows[0].items[0];
    expect(item.distanceMeters).toStrictEqual(1500);
    expect(item.condition).toStrictEqual(RouteMatrixItemCondition.ROUTE_EXISTS);
    expect(item.durationMillis).toBeUndefined();
    expect(item.localizedValues).toBeUndefined();
  });

  test("passes request options through to CalculateRouteMatrix", async () => {
    const departureTime = new Date("2026-12-04T10:00:00Z");
    const { matrix } = await MigrationRouteMatrix.computeRouteMatrix({
      origins: [
        { waypoint: { lat: 0, lng: 0, heading: 10 }, routeModifiers: { avoidTolls: true } },
        { waypoint: "Austin, TX" },
      ],
      destinations: [{ lat: 1, lng: 1 }],
      travelMode: TWO_WHEELER_TRAVEL_MODE,
      routingPreference: RoutingPreference.TRAFFIC_AWARE,
      departureTime,
      units: UnitSystem.IMPERIAL,
      fields: ["localizedValues"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.Origins).toStrictEqual([
      { Position: [0, 0], Options: { Heading: 10 } },
      { Position: [austinLocation.lng(), austinLocation.lat()] },
    ]);
    expect(input.Avoid).toStrictEqual({ TollRoads: true, TollTransponders: true });
    expect(input.TravelMode).toStrictEqual("Scooter");
    expect(input.Traffic).toStrictEqual({ Usage: "UseTrafficData" });
    expect(input.DepartureTime).toStrictEqual(departureTime.toISOString());
    expect(matrix.rows[0].items[0].localizedValues.distance).toStrictEqual("0.9 mi");
    expect(console.warn).not.toHaveBeenCalled();
  });

  test("warns when origins have different route modifiers", async () => {
    await MigrationRouteMatrix.computeRouteMatrix({
      origins: [
        { waypoint: { lat: 0, lng: 0 }, routeModifiers: { avoidTolls: true } },
        { waypoint: { lat: 1, lng: 0 }, routeModifiers: { avoidFerries: true } },
      ],
      destinations: [{ lat: 1, lng: 1 }],
      fields: ["*"],
    });

    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(mockedRoutesClientSend.mock.calls[0][0].input.Avoid).toStrictEqual({
      TollRoads: true,
      TollTransponders: true,
    });
  });

  test("walking matrices don't set traffic options", async () => {
    await MigrationRouteMatrix.computeRouteMatrix({
      origins: [{ lat: 0, lng: 0 }],
      destinations: [{ lat: 1, lng: 1 }],
      travelMode: TravelMode.WALKING,
      fields: ["*"],
    });

    const input = mockedRoutesClientSend.mock.calls[0][0].input;
    expect(input.TravelMode).toStrictEqual("Pedestrian");
    expect(input.Traffic).toBeUndefined();
  });

  test("rejects transit matrices", async () => {
    await expect(
      MigrationRouteMatrix.computeRouteMatrix({
        origins: [{ lat: 0, lng: 0 }],
        destinations: [{ lat: 1, lng: 1 }],
        travelMode: TravelMode.TRANSIT,
        fields: ["*"],
      }),
    ).rejects.toThrow("TRANSIT");
  });

  test("rejects when the Amazon Location request fails", async () => {
    mockedRoutesClientSend.mockRejectedValueOnce(new Error("Service error"));
    await expect(
      MigrationRouteMatrix.computeRouteMatrix({
        origins: [{ lat: 0, lng: 0 }],
        destinations: [{ lat: 1, lng: 1 }],
        fields: ["*"],
      }),
    ).rejects.toThrow("Service error");
  });

  test("handles an empty response", async () => {
    mockedRoutesClientSend.mockResolvedValueOnce({});
    const { matrix } = await MigrationRouteMatrix.computeRouteMatrix({
      origins: [{ lat: 0, lng: 0 }],
      destinations: [{ lat: 1, lng: 1 }],
      fields: ["*"],
    });
    expect(matrix.rows).toStrictEqual([]);
  });
});

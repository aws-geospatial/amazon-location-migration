// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { GeoPlacesClient, SuggestCommand } from "@aws-sdk/client-geo-places";

import {
  MigrationAutocompleteSessionToken,
  MigrationAutocompleteSuggestion,
  MigrationFormattableText,
  MigrationPlace,
  MigrationPlacePrediction,
  MigrationStringRange,
} from "../src/places";
import { convertSuggestResultToPlacePrediction } from "../src/places/autocomplete_suggestion";
import { MigrationCircle, MigrationLatLng, MigrationLatLngBounds } from "../src/common";

const mockedPlacesClientSend = jest.fn();
jest.mock("@aws-sdk/client-geo-places", () => ({
  ...jest.requireActual("@aws-sdk/client-geo-places"),
  GeoPlacesClient: jest.fn().mockImplementation(() => {
    return {
      send: mockedPlacesClientSend,
    };
  }),
}));

MigrationAutocompleteSuggestion._client = new GeoPlacesClient();

const coffeeShopResult = {
  Title: "Cool Coffee",
  SuggestResultItemType: "Place",
  Place: {
    PlaceId: "COFFEE_ID",
    PlaceType: "PointOfInterest",
    Address: { Label: "Cool Coffee, 123 Main St, Austin, TX 78704, United States" },
    Position: [-97.7431, 30.2672],
    Categories: [{ Id: "coffee_shop", Name: "Coffee Shop" }],
  },
  Highlights: {
    Title: [{ StartIndex: 0, EndIndex: 4, Value: "Cool" }],
    Address: { Label: [{ StartIndex: 0, EndIndex: 4, Value: "Cool" }] },
  },
};

const addressResult = {
  Title: "123 Main St, Austin, TX 78704, United States",
  SuggestResultItemType: "Place",
  Place: {
    PlaceId: "ADDRESS_ID",
    PlaceType: "PointAddress",
    Address: { Label: "123 Main St, Austin, TX 78704, United States" },
    Position: [-97.75, 30.25],
  },
};

const queryResult = {
  Title: "coffee near me",
  SuggestResultItemType: "Query",
  Query: { QueryId: "QUERY_ID", QueryType: "Category" },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockedPlacesClientSend.mockResolvedValue({
    ResultItems: [coffeeShopResult, queryResult, addressResult],
  });
});

describe("AutocompleteSuggestion.fetchAutocompleteSuggestions", () => {
  test("returns place predictions and skips query suggestions", async () => {
    const { suggestions } = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({ input: "cool" });

    expect(mockedPlacesClientSend).toHaveBeenCalledTimes(1);
    const command = mockedPlacesClientSend.mock.calls[0][0];
    expect(command).toBeInstanceOf(SuggestCommand);
    expect(command.input).toStrictEqual({
      QueryText: "cool",
      MaxResults: 5,
      AdditionalFeatures: ["Core"],
      Filter: { BoundingBox: [-180, -90, 180, 90] },
    });

    expect(suggestions.length).toStrictEqual(2);
    expect(suggestions[0]).toBeInstanceOf(MigrationAutocompleteSuggestion);

    const coffee = suggestions[0].placePrediction;
    expect(coffee).toBeInstanceOf(MigrationPlacePrediction);
    expect(coffee.placeId).toStrictEqual("COFFEE_ID");
    expect(coffee.mainText.text).toStrictEqual("Cool Coffee");
    expect(coffee.mainText.matches).toStrictEqual([new MigrationStringRange(0, 4)]);
    expect(coffee.secondaryText.text).toStrictEqual("123 Main St, Austin, TX 78704, United States");
    // The address highlight was on the title part of the label, so it doesn't apply to the secondary text
    expect(coffee.secondaryText.matches).toStrictEqual([]);
    expect(coffee.text.toString()).toStrictEqual("Cool Coffee, 123 Main St, Austin, TX 78704, United States");
    expect(coffee.text.matches).toStrictEqual([new MigrationStringRange(0, 4)]);
    expect(coffee.types).toStrictEqual(["point_of_interest", "cafe"]);
    expect(coffee.distanceMeters).toBeUndefined();

    const address = suggestions[1].placePrediction;
    expect(address.placeId).toStrictEqual("ADDRESS_ID");
    expect(address.mainText.text).toStrictEqual("123 Main St, Austin, TX 78704, United States");
    expect(address.secondaryText).toBeUndefined();
    expect(address.text.text).toStrictEqual("123 Main St, Austin, TX 78704, United States");
    expect(address.types).toStrictEqual(["premise"]);
  });

  test("toPlace returns a Place with the place ID and requested language/region", async () => {
    const { suggestions } = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: "cool",
      language: "en",
      region: "us",
      sessionToken: new MigrationAutocompleteSessionToken(),
    });

    const place = suggestions[0].placePrediction.toPlace();
    expect(place).toBeInstanceOf(MigrationPlace);
    expect(place.id).toStrictEqual("COFFEE_ID");
    expect(place.requestedLanguage).toStrictEqual("en");
    expect(place.requestedRegion).toStrictEqual("us");

    expect(mockedPlacesClientSend.mock.calls[0][0].input.Language).toStrictEqual("en");
  });

  test("toPlace without language or region", async () => {
    const { suggestions } = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({ input: "cool" });
    const place = suggestions[0].placePrediction.toPlace();
    expect(place.requestedLanguage).toBeUndefined();
    expect(place.requestedRegion).toBeUndefined();
  });

  test("computes distanceMeters from the origin and uses it as the bias position", async () => {
    const { suggestions } = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: "cool",
      origin: { lat: 30.2672, lng: -97.7431 },
    });

    expect(mockedPlacesClientSend.mock.calls[0][0].input.BiasPosition).toStrictEqual([-97.7431, 30.2672]);
    expect(suggestions[0].placePrediction.distanceMeters).toStrictEqual(0);
    expect(suggestions[1].placePrediction.distanceMeters).toBeGreaterThan(0);
  });

  test("uses locationRestriction as a bounding box filter", async () => {
    await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: "cool",
      locationRestriction: { west: -98, south: 30, east: -97, north: 31 },
      locationBias: { lat: 1, lng: 2 },
      includedRegionCodes: ["us", "ca"],
    });

    expect(mockedPlacesClientSend.mock.calls[0][0].input.Filter).toStrictEqual({
      BoundingBox: [-98, 30, -97, 31],
      IncludeCountries: ["US", "CA"],
    });
    expect(mockedPlacesClientSend.mock.calls[0][0].input.BiasPosition).toBeUndefined();
  });

  test.each([
    [{ lat: 1, lng: 2 }, { BiasPosition: [2, 1] }],
    [new MigrationLatLng(1, 2), { BiasPosition: [2, 1] }],
    [new MigrationLatLngBounds({ west: 1, south: 2, east: 3, north: 4 }), { Filter: { BoundingBox: [1, 2, 3, 4] } }],
    [{ west: 1, south: 2, east: 3, north: 4 }, { Filter: { BoundingBox: [1, 2, 3, 4] } }],
    [{ center: { lat: 1, lng: 2 }, radius: 100 }, { Filter: { Circle: { Center: [2, 1], Radius: 100 } } }],
    [
      new MigrationCircle({ center: { lat: 1, lng: 2 }, radius: 50 }),
      { Filter: { Circle: { Center: [2, 1], Radius: 50 } } },
    ],
    ["IP_BIAS", { Filter: { BoundingBox: [-180, -90, 180, 90] } }],
  ])("maps locationBias %p", async (locationBias, expected) => {
    await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: "cool",
      locationBias: locationBias as google.maps.places.LocationBias,
    });

    const input = mockedPlacesClientSend.mock.calls[0][0].input;
    expect({ BiasPosition: input.BiasPosition, Filter: input.Filter }).toStrictEqual({
      BiasPosition: undefined,
      Filter: undefined,
      ...expected,
    });
  });

  test("filters by includedPrimaryTypes", async () => {
    const { suggestions } = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: "cool",
      includedPrimaryTypes: ["cafe"],
    });

    expect(mockedPlacesClientSend.mock.calls[0][0].input.MaxResults).toStrictEqual(20);
    expect(suggestions.length).toStrictEqual(1);
    expect(suggestions[0].placePrediction.placeId).toStrictEqual("COFFEE_ID");
  });

  test("returns at most 5 suggestions", async () => {
    mockedPlacesClientSend.mockResolvedValueOnce({
      ResultItems: Array.from({ length: 8 }, (_, index) => ({
        ...addressResult,
        Place: { ...addressResult.Place, PlaceId: `ID_${index}` },
      })),
    });
    const { suggestions } = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({ input: "123" });
    expect(suggestions.length).toStrictEqual(5);
  });

  test("handles an empty response", async () => {
    mockedPlacesClientSend.mockResolvedValueOnce({});
    const { suggestions } = await MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({ input: "nothing" });
    expect(suggestions).toStrictEqual([]);
  });

  test("rejects when the Amazon Location request fails", async () => {
    mockedPlacesClientSend.mockRejectedValueOnce(new Error("Service error"));
    await expect(MigrationAutocompleteSuggestion.fetchAutocompleteSuggestions({ input: "cool" })).rejects.toThrow(
      "Service error",
    );
  });
});

describe("autocomplete data helpers", () => {
  test("FormattableText toString returns the text", () => {
    const text = new MigrationFormattableText("hello");
    expect(`${text}`).toStrictEqual("hello");
    expect(text.matches).toStrictEqual([]);
  });

  test("shifts address highlights into the secondary text", () => {
    const prediction = convertSuggestResultToPlacePrediction({
      Title: "Cool Coffee",
      SuggestResultItemType: "Place",
      Place: {
        PlaceId: "ID",
        Address: { Label: "Cool Coffee, Main St, Austin" },
      },
      Highlights: {
        Address: {
          Label: [{ StartIndex: 13, EndIndex: 17 }, { StartIndex: 0, EndIndex: 4 }, { StartIndex: 1 }],
        },
      },
    });

    expect(prediction.mainText.matches).toStrictEqual([]);
    expect(prediction.secondaryText.text).toStrictEqual("Main St, Austin");
    expect(prediction.secondaryText.matches).toStrictEqual([new MigrationStringRange(0, 4)]);
    expect(prediction.types).toStrictEqual([]);
  });

  test("keeps the full label as secondary text when it doesn't start with the title", () => {
    const prediction = convertSuggestResultToPlacePrediction({
      Title: "Statue of Liberty",
      SuggestResultItemType: "Place",
      Place: {
        PlaceId: "ID",
        Address: { Label: "Liberty Island, New York, NY" },
      },
    });

    expect(prediction.secondaryText.text).toStrictEqual("Liberty Island, New York, NY");
    expect(prediction.text.text).toStrictEqual("Statue of Liberty, Liberty Island, New York, NY");
  });

  test("handles a result without a title or address", () => {
    const prediction = convertSuggestResultToPlacePrediction({
      Title: undefined,
      SuggestResultItemType: "Place",
      Place: { PlaceId: "ID" },
    });

    expect(prediction.mainText.text).toStrictEqual("");
    expect(prediction.secondaryText).toBeUndefined();
  });
});

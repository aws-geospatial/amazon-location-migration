// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// Migration versions of the newer Places Autocomplete Data API classes, which replace the legacy AutocompleteService.
// Backed by the Amazon Location Places V2 Suggest API.
// https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data

import {
  GeoPlacesClient,
  Highlight,
  SuggestAdditionalFeature,
  SuggestCommand,
  SuggestPlaceResult,
  SuggestRequest,
  SuggestResultItem,
  SuggestResultItemType,
} from "@aws-sdk/client-geo-places";

import {
  convertAmazonErrorToGoogle,
  LatLngToLngLat,
  MapsNetworkErrorEndpoint,
  MigrationCircle,
  MigrationLatLng,
  MigrationLatLngBounds,
  RPC_ERROR_CODES,
} from "../common";
import { MigrationSpherical } from "../geometry";
import { MigrationPlace } from "./place";
import { convertAmazonCategoriesToGoogle } from "./place_conversion";

// Google returns a maximum of 5 suggestions
const MAX_SUGGESTIONS = 5;

// When filtering by includedPrimaryTypes, which Amazon Location Suggest can't filter by, we request more results
// so that there are still enough left after filtering them ourselves
const MAX_SUGGESTIONS_BEFORE_TYPE_FILTER = 20;

// Migration version of google.maps.places.AutocompleteSessionToken
// Amazon Location Places V2 doesn't use session tokens, so this is only kept so that code which creates and passes
// session tokens keeps working.
export class MigrationAutocompleteSessionToken {}

// Migration version of google.maps.places.StringRange
export class MigrationStringRange {
  readonly startOffset: number;
  readonly endOffset: number;

  constructor(startOffset: number, endOffset: number) {
    this.startOffset = startOffset;
    this.endOffset = endOffset;
  }
}

// Migration version of google.maps.places.FormattableText
export class MigrationFormattableText {
  readonly text: string;
  readonly matches: MigrationStringRange[];

  constructor(text: string, matches: MigrationStringRange[] = []) {
    this.text = text;
    this.matches = matches;
  }

  toString(): string {
    return this.text;
  }
}

// Migration version of google.maps.places.PlacePrediction
export class MigrationPlacePrediction {
  readonly distanceMeters?: number;
  readonly mainText?: MigrationFormattableText;
  readonly placeId: string;
  readonly secondaryText?: MigrationFormattableText;
  readonly text: MigrationFormattableText;
  readonly types: string[];

  #requestedLanguage?: string;
  #requestedRegion?: string;

  constructor(
    properties: {
      distanceMeters?: number;
      mainText?: MigrationFormattableText;
      placeId: string;
      secondaryText?: MigrationFormattableText;
      text: MigrationFormattableText;
      types: string[];
    },
    requestedLanguage?: string,
    requestedRegion?: string,
  ) {
    Object.assign(this, properties);
    this.#requestedLanguage = requestedLanguage;
    this.#requestedRegion = requestedRegion;
  }

  // Returns a Place that only has its id populated. Place.fetchFields needs to be called to get the place details.
  toPlace(): MigrationPlace {
    const options: google.maps.places.PlaceOptions = { id: this.placeId };
    if (this.#requestedLanguage) {
      options.requestedLanguage = this.#requestedLanguage;
    }
    if (this.#requestedRegion) {
      options.requestedRegion = this.#requestedRegion;
    }
    return new MigrationPlace(options);
  }
}

// Migration version of google.maps.places.AutocompleteSuggestion
export class MigrationAutocompleteSuggestion {
  static _client: GeoPlacesClient; // This will be populated by the top level module that creates our GeoPlaces client

  readonly placePrediction: MigrationPlacePrediction | null;

  constructor(placePrediction: MigrationPlacePrediction | null) {
    this.placePrediction = placePrediction;
  }

  // https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data#AutocompleteSuggestion.fetchAutocompleteSuggestions
  static async fetchAutocompleteSuggestions(
    request: google.maps.places.AutocompleteRequest,
  ): Promise<{ suggestions: MigrationAutocompleteSuggestion[] }> {
    const includedPrimaryTypes = request.includedPrimaryTypes ?? [];

    const input: SuggestRequest = {
      QueryText: request.input, // required
      MaxResults: includedPrimaryTypes.length ? MAX_SUGGESTIONS_BEFORE_TYPE_FILTER : MAX_SUGGESTIONS,
      AdditionalFeatures: [SuggestAdditionalFeature.CORE], // Without this, only the ID and Title will be returned
    };

    setSuggestLocationOptions(input, request);

    if (request.includedRegionCodes?.length) {
      // Amazon Location accepts alpha-2 country codes, which is what Google's CLDR region codes are
      input.Filter = {
        ...input.Filter,
        IncludeCountries: request.includedRegionCodes.map((code) => code.toUpperCase()),
      };
    }

    if (request.language) {
      input.Language = request.language;
    }

    const response = await MigrationAutocompleteSuggestion._client.send(new SuggestCommand(input)).catch((error) => {
      throw convertAmazonErrorToGoogle(error, MapsNetworkErrorEndpoint.PLACES_AUTOCOMPLETE, RPC_ERROR_CODES);
    });

    const origin = request.origin ? new MigrationLatLng(request.origin) : undefined;
    const predictions = (response.ResultItems ?? [])
      // Google's AutocompleteSuggestion only contains place predictions, so query suggestions are skipped
      .filter((result) => result.SuggestResultItemType === SuggestResultItemType.PLACE && result.Place?.PlaceId)
      .map((result) => convertSuggestResultToPlacePrediction(result, origin, request.language, request.region))
      .filter(
        (prediction) =>
          includedPrimaryTypes.length === 0 || prediction.types.some((type) => includedPrimaryTypes.includes(type)),
      )
      .slice(0, MAX_SUGGESTIONS);

    return {
      suggestions: predictions.map((prediction) => new MigrationAutocompleteSuggestion(prediction)),
    };
  }
}

function isLatLngLike(value): boolean {
  return (
    value instanceof MigrationLatLng ||
    (value != null &&
      typeof value === "object" &&
      Object.prototype.hasOwnProperty.call(value, "lat") &&
      Object.prototype.hasOwnProperty.call(value, "lng"))
  );
}

function isLatLngBoundsLike(value): boolean {
  return (
    value instanceof MigrationLatLngBounds ||
    (value != null &&
      typeof value === "object" &&
      ["west", "south", "east", "north"].every((key) => Object.prototype.hasOwnProperty.call(value, key)))
  );
}

function boundsToBoundingBox(bounds): number[] {
  const latLngBounds = new MigrationLatLngBounds(bounds);
  const southWest = latLngBounds.getSouthWest();
  const northEast = latLngBounds.getNorthEast();
  return [southWest.lng(), southWest.lat(), northEast.lng(), northEast.lat()];
}

/**
 * Sets the bias position or bounding box/circle filter on the Suggest request.
 *
 * - LocationRestriction (LatLngBounds|LatLngBoundsLiteral) is preferred, and becomes a bounding box filter
 * - LocationBias can be a LatLng|LatLngLiteral (bias position), LatLngBounds|LatLngBoundsLiteral (bounding box) or
 *   Circle|CircleLiteral (circle). The "IP_BIAS" string is ignored.
 * - Otherwise the origin is used as the bias position
 * - Otherwise a world bounding box is used, since Amazon Location needs a bias position or a filter
 */
export function setSuggestLocationOptions(input: SuggestRequest, request: google.maps.places.AutocompleteRequest) {
  const locationRestriction = request.locationRestriction;
  const locationBias = request.locationBias;

  if (locationRestriction && isLatLngBoundsLike(locationRestriction)) {
    input.Filter = { BoundingBox: boundsToBoundingBox(locationRestriction) };
    return;
  }

  if (locationBias && typeof locationBias !== "string") {
    if (isLatLngLike(locationBias)) {
      const lngLat = LatLngToLngLat(locationBias);
      if (lngLat) {
        input.BiasPosition = lngLat;
        return;
      }
    } else if (isLatLngBoundsLike(locationBias)) {
      input.Filter = { BoundingBox: boundsToBoundingBox(locationBias) };
      return;
    } else {
      // Last case is google.maps.Circle | google.maps.CircleLiteral
      const circle = new MigrationCircle(locationBias as google.maps.Circle | google.maps.CircleLiteral);
      const lngLat = LatLngToLngLat(circle.getCenter());
      if (lngLat) {
        input.Filter = {
          Circle: {
            Center: lngLat,
            Radius: circle.getRadius(),
          },
        };
        return;
      }
    }
  }

  const originLngLat = request.origin ? LatLngToLngLat(request.origin) : null;
  if (originLngLat) {
    input.BiasPosition = originLngLat;
    return;
  }

  input.Filter = { BoundingBox: [-180, -90, 180, 90] };
}

function highlightsToStringRanges(highlights: Highlight[] | undefined, offset = 0): MigrationStringRange[] {
  return (highlights ?? [])
    .filter((highlight) => highlight.StartIndex !== undefined && highlight.EndIndex !== undefined)
    .map((highlight) => new MigrationStringRange(highlight.StartIndex + offset, highlight.EndIndex + offset));
}

/**
 * Converts an Amazon Location Suggest place result into a Google PlacePrediction.
 *
 * - MainText is the result title
 * - SecondaryText is the address label, without the title if the label starts with it
 * - Text is the main text followed by the secondary text
 *
 * @param result - The Suggest result item (must be a Place result)
 * @param origin - The optional origin used to compute distanceMeters
 * @param requestedLanguage - The language from the request, passed on to toPlace
 * @param requestedRegion - The region from the request, passed on to toPlace
 */
export function convertSuggestResultToPlacePrediction(
  result: SuggestResultItem,
  origin?: MigrationLatLng,
  requestedLanguage?: string,
  requestedRegion?: string,
): MigrationPlacePrediction {
  const place = result.Place as SuggestPlaceResult;
  const title = result.Title ?? "";
  const label = place.Address?.Label ?? "";

  let secondary = label;
  let secondaryOffset = 0;
  const titlePrefix = `${title}, `;
  if (label === title) {
    secondary = "";
  } else if (title && label.startsWith(titlePrefix)) {
    secondary = label.substring(titlePrefix.length);
    secondaryOffset = titlePrefix.length;
  }

  const titleMatches = highlightsToStringRanges(result.Highlights?.Title);
  const mainText = new MigrationFormattableText(title, titleMatches);

  let secondaryText: MigrationFormattableText | undefined;
  if (secondary) {
    // Address highlights are offsets into the full label, so shift them to be offsets into the secondary text
    const secondaryMatches = highlightsToStringRanges(result.Highlights?.Address?.Label, -secondaryOffset).filter(
      (range) => range.startOffset >= 0,
    );
    secondaryText = new MigrationFormattableText(secondary, secondaryMatches);
  }

  const text = secondaryText
    ? new MigrationFormattableText(`${title}, ${secondary}`, titleMatches)
    : new MigrationFormattableText(title, titleMatches);

  let distanceMeters: number | undefined;
  if (origin && place.Position) {
    distanceMeters = MigrationSpherical.computeDistanceBetween(
      origin,
      new MigrationLatLng(place.Position[1], place.Position[0]),
    );
  }

  return new MigrationPlacePrediction(
    {
      distanceMeters,
      mainText,
      placeId: place.PlaceId,
      secondaryText,
      text,
      types: convertAmazonCategoriesToGoogle(place),
    },
    requestedLanguage,
    requestedRegion,
  );
}

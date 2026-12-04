// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

export class AddressComponent {
  longText: string | null;
  shortText: string | null;
  types: string[];
}

export class PlusCode {
  compoundCode: string | null;
  globalCode: string | null;
}

export class OpeningHours {
  periods: OpeningHoursPeriod[];
  weekdayDescriptions: string[];
}

export class OpeningHoursPeriod {
  close: OpeningHoursPoint | null;
  open: OpeningHoursPoint;
}

export class OpeningHoursPoint {
  day: number;
  hour: number;
  minute: number;
}

// google.maps.places.BusinessStatus
export enum BusinessStatus {
  CLOSED_PERMANENTLY = "CLOSED_PERMANENTLY",
  CLOSED_TEMPORARILY = "CLOSED_TEMPORARILY",
  FUTURE_OPENING = "FUTURE_OPENING",
  OPERATIONAL = "OPERATIONAL",
}

// google.maps.places.PriceLevel
export enum PriceLevel {
  EXPENSIVE = "EXPENSIVE",
  FREE = "FREE",
  INEXPENSIVE = "INEXPENSIVE",
  MODERATE = "MODERATE",
  VERY_EXPENSIVE = "VERY_EXPENSIVE",
}

// google.maps.places.RankBy, using the values that Google's Maps JavaScript API uses at runtime. Google's reference
// doesn't publish these numbers, and the numbers in @types/google.maps are alphabetical placeholders.
export enum RankBy {
  PROMINENCE = 0,
  DISTANCE = 1,
}

// google.maps.places.SearchByTextRankPreference
export enum SearchByTextRankPreference {
  DISTANCE = "DISTANCE",
  RELEVANCE = "RELEVANCE",
}

// google.maps.places.SearchNearbyRankPreference
export enum SearchNearbyRankPreference {
  DISTANCE = "DISTANCE",
  POPULARITY = "POPULARITY",
}

// google.maps.places.EVConnectorType
export enum EVConnectorType {
  CCS_COMBO_1 = "CCS_COMBO_1",
  CCS_COMBO_2 = "CCS_COMBO_2",
  CHADEMO = "CHADEMO",
  J1772 = "J1772",
  NACS = "NACS",
  OTHER = "OTHER",
  TESLA = "TESLA",
  TYPE_2 = "TYPE_2",
  UNSPECIFIED_GB_T = "UNSPECIFIED_GB_T",
  UNSPECIFIED_WALL_OUTLET = "UNSPECIFIED_WALL_OUTLET",
}

// google.maps.places.FuelType
export enum FuelType {
  BIO_DIESEL = "BIO_DIESEL",
  DIESEL = "DIESEL",
  DIESEL_PLUS = "DIESEL_PLUS",
  E100 = "E100",
  E80 = "E80",
  E85 = "E85",
  LPG = "LPG",
  METHANE = "METHANE",
  MIDGRADE = "MIDGRADE",
  PREMIUM = "PREMIUM",
  REGULAR_UNLEADED = "REGULAR_UNLEADED",
  SP100 = "SP100",
  SP91 = "SP91",
  SP91_E10 = "SP91_E10",
  SP92 = "SP92",
  SP95 = "SP95",
  SP95_E10 = "SP95_E10",
  SP98 = "SP98",
  SP99 = "SP99",
  TRUCK_DIESEL = "TRUCK_DIESEL",
}

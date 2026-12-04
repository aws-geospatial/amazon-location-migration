// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { MigrationLatLng } from "./lat_lng";

export interface LatLngAltitudeLiteral {
  lat: number;
  lng: number;
  altitude?: number;
}

// Migration version of google.maps.LatLngAltitude
// Unlike google.maps.LatLng, the lat/lng/altitude values are exposed as properties instead of methods
export class MigrationLatLngAltitude {
  #lat: number;
  #lng: number;
  #altitude: number;

  constructor(
    value: LatLngAltitudeLiteral | google.maps.LatLngLiteral | google.maps.LatLng | MigrationLatLngAltitude,
    noClampNoWrap?: boolean,
  ) {
    // Re-use the MigrationLatLng clamping/wrapping logic for the lat/lng values
    const latLng = new MigrationLatLng(value as google.maps.LatLngLiteral, noClampNoWrap);
    this.#lat = latLng.lat();
    this.#lng = latLng.lng();

    const altitude = (value as LatLngAltitudeLiteral)?.altitude;
    this.#altitude = typeof altitude === "number" ? altitude : 0;
  }

  get lat(): number {
    return this.#lat;
  }

  get lng(): number {
    return this.#lng;
  }

  get altitude(): number {
    return this.#altitude;
  }

  equals(other: MigrationLatLngAltitude | null): boolean {
    return other ? this.lat === other.lat && this.lng === other.lng && this.altitude === other.altitude : false;
  }

  toJSON(): LatLngAltitudeLiteral {
    return {
      lat: this.lat,
      lng: this.lng,
      altitude: this.altitude,
    };
  }
}

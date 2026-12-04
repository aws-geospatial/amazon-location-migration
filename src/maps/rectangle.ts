// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { MigrationLatLngBounds } from "../common/lat_lng_bounds";
import { MigrationFilledShape } from "./polygon";

// Migration version of google.maps.Rectangle
// https://developers.google.com/maps/documentation/javascript/reference/polygon#Rectangle
export class MigrationRectangle extends MigrationFilledShape {
  bounds: MigrationLatLngBounds | null = null;

  constructor(opts?: google.maps.RectangleOptions | null) {
    super();

    if (opts) {
      this.setOptions(opts);
    }
  }

  protected _getLayerPrefix(): string {
    return "rectangle";
  }

  protected _getRings(): number[][][] | null {
    if (!this.bounds || this.bounds.isEmpty()) {
      return null;
    }

    const southWest = this.bounds.getSouthWest();
    const northEast = this.bounds.getNorthEast();
    const west = southWest.lng();
    const south = southWest.lat();
    const east = northEast.lng();
    const north = northEast.lat();

    return [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ];
  }

  getBounds(): google.maps.LatLngBounds | null {
    return this.bounds;
  }

  setBounds(bounds: google.maps.LatLngBounds | google.maps.LatLngBoundsLiteral | null): void {
    if (!bounds) {
      this.bounds = null;
    } else if (bounds instanceof MigrationLatLngBounds) {
      // Keep the instance as-is, since copying an empty MigrationLatLngBounds isn't supported
      this.bounds = bounds;
    } else {
      this.bounds = new MigrationLatLngBounds(bounds);
    }
    this._draw();
  }

  setOptions(options: google.maps.RectangleOptions | null): void {
    if (options == null) {
      return;
    }

    this._setStyleOptions(options);

    if (options.bounds != null) {
      this.setBounds(options.bounds);
    } else {
      this._draw();
    }

    // Handle map option last, so if multiple options are set on creation, it only draws once at the end
    if ("map" in options) {
      this.setMap(options.map);
    }
  }
}

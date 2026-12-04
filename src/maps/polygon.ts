// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { MigrationLatLng } from "../common/lat_lng";
import { MigrationMVCObject } from "../common/mvc_object";
import { MigrationMap } from "./map";
import { GeoJSONSource } from "maplibre-gl";

type LatLngInput = google.maps.LatLng | google.maps.LatLngLiteral;
type PathInput = google.maps.MVCArray<google.maps.LatLng> | LatLngInput[];
type PathsInput = google.maps.MVCArray<google.maps.MVCArray<google.maps.LatLng>> | PathInput[] | PathInput;

// Shared drawing logic for filled shapes (Polygon and Rectangle). Each shape is drawn with a GeoJSON source and
// two layers: a fill layer and an outline layer, like MigrationCircle.
export abstract class MigrationFilledShape extends MigrationMVCObject {
  map: google.maps.Map | null = null;
  clickable = true;
  draggable = false;
  editable = false;
  fillColor = "black";
  fillOpacity = 0.3;
  strokeColor = "black";
  strokeOpacity = 1.0;
  strokeWeight = 3.0;
  visible = true;
  zIndex = 0;

  #sourceId = "";
  #fillLayerId = "";
  #lineLayerId = "";
  #loadHandlerRegistered = false;
  #skipStyleCheck = false;

  // Keep a static layer index so we can create unique layer IDs across all filled shapes
  private static layerIndex = 0;

  // Returns the GeoJSON polygon rings ([lng, lat] positions) for the shape, or null if there is nothing to draw
  protected abstract _getRings(): number[][][] | null;

  // Prefix for the MapLibre source and layer IDs
  protected abstract _getLayerPrefix(): string;

  getDraggable(): boolean {
    return this.draggable;
  }

  getEditable(): boolean {
    return this.editable;
  }

  getMap(): google.maps.Map | null {
    return this.map;
  }

  getVisible(): boolean {
    return this.visible;
  }

  setDraggable(draggable: boolean): void {
    this.draggable = draggable;
  }

  setEditable(editable: boolean): void {
    this.editable = editable;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this._draw();
  }

  setMap(map: google.maps.Map | null): void {
    // If we had a valid map and are now setting to null, remove our source and layers from the previous map
    if (this.map && map == null) {
      const maplibreMap = (this.map as unknown as MigrationMap)._getMap();

      [this.#fillLayerId, this.#lineLayerId].forEach((layerId) => {
        if (maplibreMap.getLayer(layerId)) {
          maplibreMap.removeLayer(layerId);
        }
      });
      if (maplibreMap.getSource(this.#sourceId)) {
        maplibreMap.removeSource(this.#sourceId);
      }

      this.#sourceId = "";
      this.#fillLayerId = "";
      this.#lineLayerId = "";
    }

    this.map = map;
    this._draw();
  }

  // Applies the style options that Polygon and Rectangle share
  protected _setStyleOptions(options: google.maps.PolygonOptions | google.maps.RectangleOptions): void {
    if (options.clickable != null) {
      this.clickable = options.clickable;
    }
    if (options.draggable != null) {
      this.setDraggable(options.draggable);
    }
    if (options.editable != null) {
      this.setEditable(options.editable);
    }
    if (options.fillColor != null) {
      this.fillColor = options.fillColor;
    }
    if (options.fillOpacity != null) {
      this.fillOpacity = options.fillOpacity;
    }
    if (options.strokeColor != null) {
      this.strokeColor = options.strokeColor;
    }
    if (options.strokeOpacity != null) {
      this.strokeOpacity = options.strokeOpacity;
    }
    if (options.strokeWeight != null) {
      this.strokeWeight = options.strokeWeight;
    }
    if (options.visible != null) {
      this.visible = options.visible;
    }
    if (options.zIndex != null) {
      this.zIndex = options.zIndex;
    }
  }

  // Updates the paint properties of existing layers, so style changes from setOptions are applied
  #updatePaint(maplibreMap): void {
    maplibreMap.setPaintProperty(this.#fillLayerId, "fill-color", this.fillColor);
    maplibreMap.setPaintProperty(this.#fillLayerId, "fill-opacity", this.fillOpacity);
    maplibreMap.setPaintProperty(this.#lineLayerId, "line-color", this.strokeColor);
    maplibreMap.setPaintProperty(this.#lineLayerId, "line-opacity", this.strokeOpacity);
    maplibreMap.setPaintProperty(this.#lineLayerId, "line-width", this.strokeWeight);
  }

  protected _draw(): void {
    const rings = this._getRings();
    if (!this.map || !rings || rings.length === 0) {
      return;
    }

    const maplibreMap = (this.map as unknown as MigrationMap)._getMap();

    // Assign source and layer IDs once per shape instance, before checking style load
    if (!this.#sourceId) {
      const prefix = this._getLayerPrefix();
      this.#sourceId = `${prefix}-source-${MigrationFilledShape.layerIndex}`;
      this.#fillLayerId = `${prefix}-fill-${MigrationFilledShape.layerIndex}`;
      this.#lineLayerId = `${prefix}-line-${MigrationFilledShape.layerIndex}`;
      MigrationFilledShape.layerIndex++;
    }

    const visibility = this.visible ? "visible" : "none";
    const feature: GeoJSON.Feature<GeoJSON.Polygon> = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: rings,
      },
    };

    const source = maplibreMap.getSource(this.#sourceId) as GeoJSONSource;
    if (source && maplibreMap.getLayer(this.#fillLayerId) && maplibreMap.getLayer(this.#lineLayerId)) {
      source.setData(feature);
      maplibreMap.setLayoutProperty(this.#fillLayerId, "visibility", visibility);
      maplibreMap.setLayoutProperty(this.#lineLayerId, "visibility", visibility);
      this.#updatePaint(maplibreMap);
      return;
    }

    // If we try to add layers before the map's style has loaded, it will throw an error,
    // so queue the drawing until the style has loaded
    if (!this.#skipStyleCheck && !maplibreMap.isStyleLoaded()) {
      if (!this.#loadHandlerRegistered) {
        this.#loadHandlerRegistered = true;
        maplibreMap.once("style.load", () => {
          this.#loadHandlerRegistered = false;
          this.#skipStyleCheck = true;
          this._draw();
          this.#skipStyleCheck = false;
        });
      }
      return;
    }

    maplibreMap.addSource(this.#sourceId, {
      type: "geojson",
      data: feature,
    });

    maplibreMap.addLayer({
      id: this.#fillLayerId,
      type: "fill",
      source: this.#sourceId,
      layout: {
        visibility: visibility,
      },
      paint: {
        "fill-color": this.fillColor,
        "fill-opacity": this.fillOpacity,
      },
    });

    maplibreMap.addLayer({
      id: this.#lineLayerId,
      type: "line",
      source: this.#sourceId,
      layout: {
        "line-join": "round",
        visibility: visibility,
      },
      paint: {
        "line-color": this.strokeColor,
        "line-opacity": this.strokeOpacity,
        "line-width": this.strokeWeight,
      },
    });
  }
}

function toLatLngArray(path: PathInput): MigrationLatLng[] {
  const points = Array.isArray(path) ? path : path.getArray();
  return points.map((point) => (point instanceof MigrationLatLng ? point : new MigrationLatLng(point)));
}

function isLatLngInput(value): boolean {
  return (
    value instanceof MigrationLatLng || (value != null && typeof value === "object" && "lat" in value && "lng" in value)
  );
}

// Migration version of google.maps.Polygon
// https://developers.google.com/maps/documentation/javascript/reference/polygon#Polygon
export class MigrationPolygon extends MigrationFilledShape {
  geodesic = false;
  paths: MigrationLatLng[][] = [];

  constructor(opts?: google.maps.PolygonOptions | null) {
    super();

    if (opts) {
      this.setOptions(opts);
    }
  }

  protected _getLayerPrefix(): string {
    return "polygon";
  }

  // GeoJSON rings need to be closed, and a ring needs at least 3 points
  protected _getRings(): number[][][] | null {
    const rings = this.paths
      .filter((path) => path.length >= 3)
      .map((path) => {
        const ring = path.map((latLng) => [latLng.lng(), latLng.lat()]);
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          ring.push([first[0], first[1]]);
        }
        return ring;
      });
    return rings.length ? rings : null;
  }

  // Returns an MVCArray-like wrapper around a path, so edits through it redraw the polygon
  #createPathArray(path: MigrationLatLng[]): google.maps.MVCArray<google.maps.LatLng> {
    const toLatLng = (elem: LatLngInput) => (elem instanceof MigrationLatLng ? elem : new MigrationLatLng(elem));
    const mvcArray = {
      clear: () => {
        path.length = 0;
        this._draw();
      },
      forEach: (callback: (elem: google.maps.LatLng, i: number) => void) => path.forEach(callback),
      getArray: () => path,
      getAt: (i: number) => path[i],
      getLength: () => path.length,
      insertAt: (i: number, elem: LatLngInput) => {
        path.splice(i, 0, toLatLng(elem));
        this._draw();
      },
      pop: () => {
        const result = path.pop();
        this._draw();
        return result;
      },
      push: (elem: LatLngInput) => {
        const result = path.push(toLatLng(elem));
        this._draw();
        return result;
      },
      removeAt: (i: number) => {
        const result = path.splice(i, 1)[0];
        this._draw();
        return result;
      },
      setAt: (i: number, elem: LatLngInput) => {
        path[i] = toLatLng(elem);
        this._draw();
      },
    };
    return mvcArray as unknown as google.maps.MVCArray<google.maps.LatLng>;
  }

  // Returns the first path
  getPath(): google.maps.MVCArray<google.maps.LatLng> {
    if (this.paths.length === 0) {
      this.paths.push([]);
    }
    return this.#createPathArray(this.paths[0]);
  }

  getPaths(): google.maps.MVCArray<google.maps.MVCArray<google.maps.LatLng>> {
    const pathArrays = this.paths.map((path) => this.#createPathArray(path));
    const mvcArray = {
      forEach: (callback: (elem: google.maps.MVCArray<google.maps.LatLng>, i: number) => void) =>
        pathArrays.forEach(callback),
      getArray: () => pathArrays,
      getAt: (i: number) => pathArrays[i],
      getLength: () => pathArrays.length,
    };
    return mvcArray as unknown as google.maps.MVCArray<google.maps.MVCArray<google.maps.LatLng>>;
  }

  setPath(path: PathInput | null): void {
    this.paths = path ? [toLatLngArray(path)] : [];
    this._draw();
  }

  setPaths(paths: PathsInput | null): void {
    if (!paths) {
      this.paths = [];
    } else {
      const outer = Array.isArray(paths) ? paths : (paths as google.maps.MVCArray<unknown>).getArray();
      if (outer.length === 0 || isLatLngInput(outer[0])) {
        // A single path
        this.paths = [toLatLngArray(paths as PathInput)];
      } else {
        this.paths = (outer as PathInput[]).map((path) => toLatLngArray(path));
      }
    }
    this._draw();
  }

  setOptions(options: google.maps.PolygonOptions | null): void {
    if (options == null) {
      return;
    }

    this._setStyleOptions(options);

    if (options.geodesic != null) {
      this.geodesic = options.geodesic;
    }

    if (options.paths != null) {
      this.setPaths(options.paths as PathsInput);
    } else {
      this._draw();
    }

    // Handle map option last, so if multiple options are set on creation, it only draws once at the end
    if ("map" in options) {
      this.setMap(options.map);
    }
  }
}

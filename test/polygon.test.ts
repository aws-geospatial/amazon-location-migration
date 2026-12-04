// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { MigrationMap, MigrationPolygon, MigrationRectangle } from "../src/maps";
import { MigrationLatLng, MigrationLatLngBounds } from "../src/common";

// Mock maplibre because it requires a valid DOM container to create a Map
// LatLngBounds is backed by the MapLibre LngLatBounds, so keep the real LngLat/LngLatBounds classes
jest.mock("maplibre-gl", () => {
  const actual = jest.requireActual("maplibre-gl");
  return {
    ...jest.createMockFromModule<typeof import("maplibre-gl")>("maplibre-gl"),
    LngLat: actual.LngLat,
    LngLatBounds: actual.LngLatBounds,
  };
});
import { Map as MapLibreMap } from "maplibre-gl";

afterEach(() => {
  jest.clearAllMocks();
});

const triangle = [
  { lat: 0, lng: 0 },
  { lat: 1, lng: 0 },
  { lat: 1, lng: 1 },
];
const closedTriangleRing = [
  [0, 0],
  [0, 1],
  [1, 1],
  [0, 0],
];

// Creates a MigrationMap backed by a mock MapLibre map. When `existing` is true, the mock reports that the
// source and layers already exist, so the shape updates them instead of adding them.
const createTestMap = (existing = false, styleLoaded = true) => {
  const mockSource = { setData: jest.fn() };
  const mockMapLibreMap = {
    isStyleLoaded: jest.fn().mockReturnValue(styleLoaded),
    once: jest.fn(),
    addSource: jest.fn(),
    addLayer: jest.fn(),
    removeSource: jest.fn(),
    removeLayer: jest.fn(),
    setLayoutProperty: jest.fn(),
    setPaintProperty: jest.fn(),
    getSource: jest.fn().mockReturnValue(existing ? mockSource : null),
    getLayer: jest.fn().mockReturnValue(existing ? {} : null),
  };
  const testMap = new MigrationMap(null, {});
  testMap._setMap(mockMapLibreMap as unknown as MapLibreMap);
  return { testMap: testMap as unknown as google.maps.Map, mockMapLibreMap, mockSource };
};

describe("MigrationPolygon", () => {
  test("creates a polygon with default options", () => {
    const polygon = new MigrationPolygon();

    expect(polygon.paths).toStrictEqual([]);
    expect(polygon.getMap()).toBeNull();
    expect(polygon.getVisible()).toBe(true);
    expect(polygon.getDraggable()).toBe(false);
    expect(polygon.getEditable()).toBe(false);
    expect(polygon.fillColor).toBe("black");
    expect(polygon.fillOpacity).toBe(0.3);
  });

  test("applies options", () => {
    const polygon = new MigrationPolygon({
      paths: triangle,
      clickable: false,
      draggable: true,
      editable: true,
      fillColor: "#FF0000",
      fillOpacity: 0.5,
      geodesic: true,
      strokeColor: "#00FF00",
      strokeOpacity: 0.8,
      strokeWeight: 2,
      visible: false,
      zIndex: 5,
    });

    expect(polygon.paths.length).toBe(1);
    expect(polygon.paths[0].map((latLng) => latLng.toJSON())).toStrictEqual(triangle);
    expect(polygon.clickable).toBe(false);
    expect(polygon.getDraggable()).toBe(true);
    expect(polygon.getEditable()).toBe(true);
    expect(polygon.fillColor).toBe("#FF0000");
    expect(polygon.fillOpacity).toBe(0.5);
    expect(polygon.geodesic).toBe(true);
    expect(polygon.strokeColor).toBe("#00FF00");
    expect(polygon.strokeOpacity).toBe(0.8);
    expect(polygon.strokeWeight).toBe(2);
    expect(polygon.getVisible()).toBe(false);
    expect(polygon.zIndex).toBe(5);
  });

  test("setOptions with null does nothing", () => {
    const polygon = new MigrationPolygon(null);
    polygon.setOptions(null);
    expect(polygon.paths).toStrictEqual([]);
  });

  test("draws a closed polygon with fill and outline layers", () => {
    const { testMap, mockMapLibreMap } = createTestMap();

    new MigrationPolygon({
      paths: triangle,
      fillColor: "red",
      fillOpacity: 0.4,
      strokeColor: "blue",
      strokeOpacity: 0.9,
      strokeWeight: 4,
      map: testMap,
    });

    expect(mockMapLibreMap.addSource).toHaveBeenCalledTimes(1);
    const [sourceId, source] = mockMapLibreMap.addSource.mock.calls[0];
    expect(sourceId).toMatch(/^polygon-source-\d+$/);
    expect(source.data.geometry).toStrictEqual({ type: "Polygon", coordinates: [closedTriangleRing] });

    expect(mockMapLibreMap.addLayer).toHaveBeenCalledTimes(2);
    const fillLayer = mockMapLibreMap.addLayer.mock.calls[0][0];
    expect(fillLayer.type).toBe("fill");
    expect(fillLayer.source).toBe(sourceId);
    expect(fillLayer.paint).toStrictEqual({ "fill-color": "red", "fill-opacity": 0.4 });
    expect(fillLayer.layout.visibility).toBe("visible");
    const lineLayer = mockMapLibreMap.addLayer.mock.calls[1][0];
    expect(lineLayer.type).toBe("line");
    expect(lineLayer.paint).toStrictEqual({ "line-color": "blue", "line-opacity": 0.9, "line-width": 4 });
  });

  test("supports multiple paths (holes) and already closed rings", () => {
    const { testMap, mockMapLibreMap } = createTestMap();
    const outer = [
      { lat: 0, lng: 0 },
      { lat: 10, lng: 0 },
      { lat: 10, lng: 10 },
      { lat: 0, lng: 10 },
      { lat: 0, lng: 0 },
    ];

    const polygon = new MigrationPolygon({ map: testMap });
    polygon.setPaths([outer, triangle, [{ lat: 5, lng: 5 }]]);

    const coordinates = mockMapLibreMap.addSource.mock.calls[0][1].data.geometry.coordinates;
    // The ring with fewer than 3 points is skipped, and the already closed ring isn't closed again
    expect(coordinates.length).toBe(2);
    expect(coordinates[0].length).toBe(5);
    expect(coordinates[1]).toStrictEqual(closedTriangleRing);
    expect(polygon.getPaths().getLength()).toBe(3);
  });

  test("setPaths accepts a single path, MVCArrays and null", () => {
    const polygon = new MigrationPolygon();

    polygon.setPaths(triangle);
    expect(polygon.paths.length).toBe(1);

    const other = new MigrationPolygon({ paths: triangle });
    polygon.setPaths(other.getPaths());
    expect(polygon.paths.length).toBe(1);
    expect(polygon.paths[0].length).toBe(3);

    polygon.setPaths(other.getPath());
    expect(polygon.paths.length).toBe(1);

    polygon.setPaths([]);
    expect(polygon.paths).toStrictEqual([[]]);

    polygon.setPaths(null);
    expect(polygon.paths).toStrictEqual([]);
  });

  test("setPath replaces the paths with a single path", () => {
    const polygon = new MigrationPolygon({ paths: [triangle, triangle] });
    polygon.setPath([new MigrationLatLng(1, 2), { lat: 3, lng: 4 }, { lat: 5, lng: 6 }]);
    expect(polygon.paths.length).toBe(1);
    expect(polygon.paths[0][1]).toBeInstanceOf(MigrationLatLng);

    polygon.setPath(null);
    expect(polygon.paths).toStrictEqual([]);
  });

  test("getPath returns an editable path that redraws the polygon", () => {
    const { testMap, mockMapLibreMap, mockSource } = createTestMap(true);
    const polygon = new MigrationPolygon({ map: testMap });

    const path = polygon.getPath();
    expect(path.getLength()).toBe(0);
    path.push(new MigrationLatLng(0, 0));
    path.push({ lat: 1, lng: 0 } as unknown as google.maps.LatLng);
    expect(mockSource.setData).not.toHaveBeenCalled();

    path.insertAt(2, { lat: 1, lng: 1 } as unknown as google.maps.LatLng);
    expect(mockSource.setData).toHaveBeenCalledTimes(1);
    expect(mockSource.setData.mock.calls[0][0].geometry.coordinates).toStrictEqual([closedTriangleRing]);
    expect(mockMapLibreMap.setPaintProperty).toHaveBeenCalled();

    path.setAt(0, { lat: 0, lng: 0.5 } as unknown as google.maps.LatLng);
    expect(path.getAt(0).lng()).toBe(0.5);
    let count = 0;
    path.forEach(() => count++);
    expect(count).toBe(3);
    expect(path.getArray().length).toBe(3);

    expect(path.removeAt(0).lng()).toBe(0.5);
    expect(path.pop().lng()).toBe(1);
    path.clear();
    expect(polygon.paths[0]).toStrictEqual([]);
  });

  test("getPaths forEach and getAt", () => {
    const polygon = new MigrationPolygon({ paths: [triangle, triangle] });
    const paths = polygon.getPaths();
    let count = 0;
    paths.forEach(() => count++);
    expect(count).toBe(2);
    expect(paths.getAt(1).getLength()).toBe(3);
    expect(paths.getArray().length).toBe(2);
  });

  test("updates the existing source and layers instead of re-adding them", () => {
    const { testMap, mockMapLibreMap, mockSource } = createTestMap(true);
    const polygon = new MigrationPolygon({ paths: triangle, map: testMap });

    polygon.setOptions({ fillColor: "green" });
    polygon.setVisible(false);

    expect(mockMapLibreMap.addSource).not.toHaveBeenCalled();
    expect(mockSource.setData).toHaveBeenCalled();
    expect(mockMapLibreMap.setPaintProperty).toHaveBeenCalledWith(
      expect.stringMatching(/^polygon-fill-/),
      "fill-color",
      "green",
    );
    expect(mockMapLibreMap.setLayoutProperty).toHaveBeenLastCalledWith(
      expect.stringMatching(/^polygon-line-/),
      "visibility",
      "none",
    );
  });

  test("waits for the style to load before drawing", () => {
    const { testMap, mockMapLibreMap } = createTestMap(false, false);
    const polygon = new MigrationPolygon({ paths: triangle, map: testMap });
    polygon.setVisible(true);

    expect(mockMapLibreMap.addSource).not.toHaveBeenCalled();
    // Only one handler is registered even though the polygon was drawn twice
    expect(mockMapLibreMap.once).toHaveBeenCalledTimes(1);
    expect(mockMapLibreMap.once.mock.calls[0][0]).toBe("style.load");

    // Fire the style.load handler
    mockMapLibreMap.once.mock.calls[0][1]();
    expect(mockMapLibreMap.addSource).toHaveBeenCalledTimes(1);
    expect(mockMapLibreMap.addLayer).toHaveBeenCalledTimes(2);
  });

  test("doesn't draw without a map or without a valid path", () => {
    const { testMap, mockMapLibreMap } = createTestMap();
    new MigrationPolygon({ paths: triangle });
    new MigrationPolygon({ paths: [{ lat: 0, lng: 0 }], map: testMap });
    expect(mockMapLibreMap.addSource).not.toHaveBeenCalled();
  });

  test("removes its source and layers when the map is set to null", () => {
    const { testMap, mockMapLibreMap } = createTestMap(true);
    const polygon = new MigrationPolygon({ paths: triangle, map: testMap });

    polygon.setMap(null);

    expect(polygon.getMap()).toBeNull();
    expect(mockMapLibreMap.removeLayer).toHaveBeenCalledTimes(2);
    expect(mockMapLibreMap.removeSource).toHaveBeenCalledTimes(1);
  });

  test("setMap(null) when the layers were never added", () => {
    const { testMap, mockMapLibreMap } = createTestMap();
    const polygon = new MigrationPolygon({ map: testMap });
    polygon.setMap(null);
    expect(mockMapLibreMap.removeLayer).not.toHaveBeenCalled();
    expect(mockMapLibreMap.removeSource).not.toHaveBeenCalled();
  });
});

describe("MigrationRectangle", () => {
  const bounds = { west: 1, south: 2, east: 3, north: 4 };

  test("creates a rectangle with bounds and options", () => {
    const rectangle = new MigrationRectangle({ bounds, fillColor: "red", strokeWeight: 1 });

    expect(rectangle.getBounds()).toBeInstanceOf(MigrationLatLngBounds);
    expect(rectangle.getBounds().toJSON()).toStrictEqual(bounds);
    expect(rectangle.fillColor).toBe("red");
    expect(rectangle.strokeWeight).toBe(1);
  });

  test("draws the bounds as a closed polygon", () => {
    const { testMap, mockMapLibreMap } = createTestMap();
    new MigrationRectangle({ bounds: new MigrationLatLngBounds(bounds), map: testMap });

    const [sourceId, source] = mockMapLibreMap.addSource.mock.calls[0];
    expect(sourceId).toMatch(/^rectangle-source-\d+$/);
    expect(source.data.geometry.coordinates).toStrictEqual([
      [
        [1, 2],
        [3, 2],
        [3, 4],
        [1, 4],
        [1, 2],
      ],
    ]);
    expect(mockMapLibreMap.addLayer).toHaveBeenCalledTimes(2);
  });

  test("setBounds updates the drawn rectangle", () => {
    const { testMap, mockSource } = createTestMap(true);
    const rectangle = new MigrationRectangle({ map: testMap });
    expect(mockSource.setData).not.toHaveBeenCalled();

    rectangle.setBounds({ west: 0, south: 0, east: 1, north: 1 });
    expect(mockSource.setData).toHaveBeenCalledTimes(1);

    rectangle.setBounds(null);
    expect(rectangle.getBounds()).toBeNull();
    expect(mockSource.setData).toHaveBeenCalledTimes(1);
  });

  test("setOptions with null does nothing and empty bounds aren't drawn", () => {
    const { testMap, mockMapLibreMap } = createTestMap();
    const rectangle = new MigrationRectangle(null);
    rectangle.setOptions(null);
    expect(rectangle.getBounds()).toBeNull();

    rectangle.setOptions({ bounds: new MigrationLatLngBounds(), map: testMap });
    expect(mockMapLibreMap.addSource).not.toHaveBeenCalled();
  });
});

// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

// Setup fake HTMLScriptElement so that our unit test can simulate the migration SDK
// retrieving its configuration from the URLSearchParams
const testAPIKey = "123456789";
const testMapName = "TestMap";
const testCallback = "testCallback";
const testCurrentScript = document.createElement("src") as HTMLScriptElement;
testCurrentScript.src = `amazonLocationMigrationSDK.js?callback=${testCallback}&map=${testMapName}apiKey=${testAPIKey}`;

// Override the document.currentScript with our fake HTMLScriptElement
Object.defineProperty(document, "currentScript", {
  value: testCurrentScript,
});

// Create a mock callback function so we can verify the migration SDK calls it after loading
const mockMigrationCallback = jest.fn();
// eslint-disable-next-line  @typescript-eslint/no-explicit-any
(window as any)[testCallback] = mockMigrationCallback;

// Import the migration SDK after our mock script HTMLScriptElement has been setup
import "../src/index";

// Spy on console.error so we can verify it gets called in error cases
jest.spyOn(console, "error").mockImplementation(() => {});

afterEach(() => {
  jest.clearAllMocks();
});

test("importing the SDK should populate google.maps namespace for direct loading", () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  // Core classes
  expect(google.maps).toHaveProperty("Circle");
  expect(google.maps).toHaveProperty("ColorScheme");
  expect(google.maps).toHaveProperty("ControlPosition");
  expect(google.maps).toHaveProperty("LatLng");
  expect(google.maps).toHaveProperty("LatLngAltitude");
  expect(google.maps).toHaveProperty("LatLngBounds");
  expect(google.maps).toHaveProperty("MVCObject");
  expect(google.maps).toHaveProperty("Point");
  expect(google.maps).toHaveProperty("Size");
  expect(google.maps).toHaveProperty("SymbolPath");
  expect(google.maps).toHaveProperty("event");

  // Errors
  expect(google.maps).toHaveProperty("MapsNetworkError");
  expect(google.maps).toHaveProperty("MapsNetworkErrorEndpoint");
  expect(google.maps).toHaveProperty("MapsRequestError");
  expect(google.maps).toHaveProperty("MapsServerError");

  // Maps and controls (e.g. Markers)
  expect(google.maps).toHaveProperty("FeatureType");
  expect(google.maps).toHaveProperty("Map");
  expect(google.maps).toHaveProperty("MapTypeControlStyle");
  expect(google.maps).toHaveProperty("MapTypeId");
  expect(google.maps).toHaveProperty("MaxZoomStatus");
  expect(google.maps).toHaveProperty("RenderingType");
  expect(google.maps).toHaveProperty("StrokePosition");
  expect(google.maps).toHaveProperty("Animation");
  expect(google.maps).toHaveProperty("CollisionBehavior");
  expect(google.maps).toHaveProperty("Marker");
  expect(google.maps.marker).toHaveProperty("AdvancedMarkerElement");
  expect(google.maps.marker).toHaveProperty("PinElement");
  expect(google.maps).toHaveProperty("Polygon");
  expect(google.maps).toHaveProperty("Polyline");
  expect(google.maps).toHaveProperty("Rectangle");

  // Map layers
  expect(google.maps).toHaveProperty("TrafficLayer");
  expect(google.maps).toHaveProperty("TransitLayer");

  // Directions classes
  expect(google.maps).toHaveProperty("DirectionsRenderer");
  expect(google.maps).toHaveProperty("DirectionsService");
  expect(google.maps).toHaveProperty("DirectionsStatus");
  expect(google.maps).toHaveProperty("TrafficModel");
  expect(google.maps).toHaveProperty("TransitRoutePreference");
  expect(google.maps).toHaveProperty("TravelMode");
  expect(google.maps).toHaveProperty("DistanceMatrixService");
  expect(google.maps).toHaveProperty("DistanceMatrixElementStatus");
  expect(google.maps).toHaveProperty("DistanceMatrixStatus");

  // Routes library classes (google.maps.routes)
  expect(google.maps.routes).toHaveProperty("PolylineQuality");
  expect(google.maps.routes).toHaveProperty("Route");
  expect(google.maps.routes).toHaveProperty("RouteMatrix");
  expect(google.maps.routes).toHaveProperty("RouteMatrixItemCondition");
  expect(google.maps.routes).toHaveProperty("RoutingPreference");

  // Places classes
  expect(google.maps.places).toHaveProperty("AddressComponent");
  expect(google.maps.places).toHaveProperty("Autocomplete");
  expect(google.maps.places).toHaveProperty("AutocompleteService");
  expect(google.maps.places).toHaveProperty("AutocompleteSessionToken");
  expect(google.maps.places).toHaveProperty("AutocompleteSuggestion");
  expect(google.maps.places).toHaveProperty("BusinessStatus");
  expect(google.maps.places).toHaveProperty("EVConnectorType");
  expect(google.maps.places).toHaveProperty("FuelType");
  expect(google.maps.places).toHaveProperty("PriceLevel");
  expect(google.maps.places).toHaveProperty("RankBy");
  expect(google.maps.places).toHaveProperty("SearchByTextRankPreference");
  expect(google.maps.places).toHaveProperty("SearchNearbyRankPreference");
  expect(google.maps.places).toHaveProperty("FormattableText");
  expect(google.maps.places).toHaveProperty("PlacePrediction");
  expect(google.maps.places).toHaveProperty("StringRange");
  expect(google.maps.places).toHaveProperty("OpeningHours");
  expect(google.maps.places).toHaveProperty("OpeningHoursPeriod");
  expect(google.maps.places).toHaveProperty("OpeningHoursPoint");
  expect(google.maps.places).toHaveProperty("Place");
  expect(google.maps.places).toHaveProperty("PlacesService");
  expect(google.maps.places).toHaveProperty("PlacesServiceStatus");
  expect(google.maps.places).toHaveProperty("PlusCode");
  expect(google.maps.places).toHaveProperty("SearchBox");

  // Geocoder classes
  expect(google.maps).toHaveProperty("Containment");
  expect(google.maps).toHaveProperty("ExtraGeocodeComputation");
  expect(google.maps).toHaveProperty("Geocoder");
  expect(google.maps).toHaveProperty("GeocoderLocationType");
  expect(google.maps).toHaveProperty("GeocoderStatus");
  expect(google.maps).toHaveProperty("SpatialRelationship");

  // Geometry classes
  expect(google.maps.geometry).toHaveProperty("encoding");
  expect(google.maps.geometry).toHaveProperty("spherical");
  expect(google.maps.geometry).toHaveProperty("poly");

  // Verify our mock callback has been invoked after loading the SDK
  expect(mockMigrationCallback).toHaveBeenCalledTimes(1);
});

test("can dynamically import core classes", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const {
    ColorScheme,
    ControlPosition,
    LatLng,
    LatLngAltitude,
    LatLngBounds,
    MapsNetworkError,
    MapsNetworkErrorEndpoint,
    MapsRequestError,
    MapsServerError,
    MVCObject,
    Point,
    Size,
    SymbolPath,
    event,
  } = await google.maps.importLibrary("core");

  expect(LatLngAltitude).toBeDefined();
  expect(MapsNetworkError).toBeDefined();
  expect(MapsNetworkErrorEndpoint).toBeDefined();
  expect(MapsRequestError).toBeDefined();
  expect(MapsServerError).toBeDefined();
  expect(SymbolPath).toBeDefined();

  expect(ColorScheme).toBeDefined();
  expect(ControlPosition).toBeDefined();
  expect(LatLng).toBeDefined();
  expect(LatLngBounds).toBeDefined();
  expect(MVCObject).toBeDefined();
  expect(Point).toBeDefined();
  expect(Size).toBeDefined();
  expect(event.addListener).toBeDefined();
  expect(event.addListenerOnce).toBeDefined();
  expect(event.removeListener).toBeDefined();
});

test("can dynamically import maps classes", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const {
    Circle,
    FeatureType,
    InfoWindow,
    Map,
    MapTypeControlStyle,
    MapTypeId,
    MaxZoomStatus,
    Point,
    Polygon,
    Polyline,
    Rectangle,
    RenderingType,
    Size,
    StrokePosition,
    TrafficLayer,
    TransitLayer,
  } = await google.maps.importLibrary("maps");

  expect(FeatureType).toBeDefined();
  expect(MapTypeControlStyle).toBeDefined();
  expect(MaxZoomStatus).toBeDefined();
  expect(RenderingType).toBeDefined();
  expect(StrokePosition).toBeDefined();

  expect(Polygon).toBeDefined();
  expect(Rectangle).toBeDefined();

  expect(Circle).toBeDefined();
  expect(InfoWindow).toBeDefined();
  expect(Map).toBeDefined();
  expect(MapTypeId).toBeDefined();
  expect(Point).toBeDefined();
  expect(Polyline).toBeDefined();
  expect(Size).toBeDefined();
  expect(TrafficLayer).toBeDefined();
  expect(TransitLayer).toBeDefined();
});

test("can dynamically import places classes", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const {
    AddressComponent,
    Autocomplete,
    AutocompleteService,
    AutocompleteSessionToken,
    AutocompleteSuggestion,
    BusinessStatus,
    Containment,
    EVConnectorType,
    FormattableText,
    FuelType,
    OpeningHours,
    OpeningHoursPeriod,
    OpeningHoursPoint,
    Place,
    PlacePrediction,
    PlacesService,
    PlacesServiceStatus,
    PlusCode,
    PriceLevel,
    RankBy,
    SearchBox,
    SearchByTextRankPreference,
    SearchNearbyRankPreference,
    SpatialRelationship,
    StringRange,
  } = await google.maps.importLibrary("places");

  expect(BusinessStatus).toBeDefined();
  expect(Containment).toBeDefined();
  expect(EVConnectorType).toBeDefined();
  expect(FuelType).toBeDefined();
  expect(PriceLevel).toBeDefined();
  expect(RankBy).toBeDefined();
  expect(SearchByTextRankPreference).toBeDefined();
  expect(SearchNearbyRankPreference).toBeDefined();
  expect(SpatialRelationship).toBeDefined();

  expect(AutocompleteSessionToken).toBeDefined();
  expect(AutocompleteSuggestion.fetchAutocompleteSuggestions).toBeDefined();
  expect(FormattableText).toBeDefined();
  expect(PlacePrediction).toBeDefined();
  expect(StringRange).toBeDefined();

  expect(AddressComponent).toBeDefined();
  expect(Autocomplete).toBeDefined();
  expect(AutocompleteService).toBeDefined();
  expect(OpeningHours).toBeDefined();
  expect(OpeningHoursPeriod).toBeDefined();
  expect(OpeningHoursPoint).toBeDefined();
  expect(Place).toBeDefined();
  expect(PlacesService).toBeDefined();
  expect(PlacesServiceStatus).toBeDefined();
  expect(PlusCode).toBeDefined();
  expect(SearchBox).toBeDefined();
});

test("can dynamically import routes classes", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const {
    DirectionsRenderer,
    DirectionsService,
    DistanceMatrixService,
    DirectionsStatus,
    TravelMode,
    DistanceMatrixElementStatus,
    DistanceMatrixStatus,
    PolylineQuality,
    Route,
    RouteMatrix,
    RouteMatrixItemCondition,
    RoutingPreference,
    TrafficModel,
    TransitRoutePreference,
  } = await google.maps.importLibrary("routes");

  expect(PolylineQuality).toBeDefined();
  expect(TrafficModel).toBeDefined();
  expect(TransitRoutePreference).toBeDefined();

  expect(Route).toBeDefined();
  expect(Route.computeRoutes).toBeDefined();
  expect(RouteMatrix).toBeDefined();
  expect(RouteMatrix.computeRouteMatrix).toBeDefined();
  expect(RouteMatrixItemCondition).toBeDefined();
  expect(RoutingPreference).toBeDefined();

  expect(DirectionsRenderer).toBeDefined();
  expect(DirectionsService).toBeDefined();
  expect(DistanceMatrixService);
  expect(DirectionsStatus).toBeDefined();
  expect(TravelMode).toBeDefined();
  expect(DistanceMatrixElementStatus).toBeDefined();
  expect(DistanceMatrixStatus).toBeDefined();
});

test("can dynamically import marker classes", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const { AdvancedMarkerElement, Animation, CollisionBehavior, Marker, PinElement, Point, Size } =
    await google.maps.importLibrary("marker");

  expect(AdvancedMarkerElement).toBeDefined();
  expect(Animation).toBeDefined();
  expect(CollisionBehavior).toBeDefined();
  expect(PinElement).toBeDefined();
  expect(Marker).toBeDefined();
  expect(Point).toBeDefined();
  expect(Size).toBeDefined();
});

test("can dynamically import geocoder classes", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const { Containment, ExtraGeocodeComputation, Geocoder, GeocoderLocationType, GeocoderStatus, SpatialRelationship } =
    await google.maps.importLibrary("geocoding");

  expect(Containment).toBeDefined();
  expect(ExtraGeocodeComputation).toBeDefined();
  expect(Geocoder).toBeDefined();
  expect(GeocoderLocationType).toBeDefined();
  expect(GeocoderStatus).toBeDefined();
  expect(SpatialRelationship).toBeDefined();
});

test("can dynamically import geometry classes", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const { encoding, spherical, poly } = await google.maps.importLibrary("geometry");

  expect(encoding).toBeDefined();
  expect(encoding.encodePath).toBeDefined();
  expect(encoding.decodePath).toBeDefined();
  expect(spherical).toBeDefined();
  expect(spherical.computeDistanceBetween).toBeDefined();
  expect(spherical.computeHeading).toBeDefined();
  expect(poly).toBeDefined();
  expect(poly.containsLocation).toBeDefined();
  expect(poly.isLocationOnEdge).toBeDefined();
});

test("should report an error if a library we don't support is requested", async () => {
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  const google = (window as any).google;

  const { ThisClassWontExist } = await google.maps.importLibrary("INVALID_LIBRARY");

  expect(ThisClassWontExist).toBeUndefined();
  expect(console.error).toHaveBeenCalledTimes(1);
});

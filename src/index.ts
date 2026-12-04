// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: Apache-2.0

import { withAPIKey } from "@aws/amazon-location-utilities-auth-helper";
import { GeoPlacesClient } from "@aws-sdk/client-geo-places";
import { GeoRoutesClient } from "@aws-sdk/client-geo-routes";
import { getVersion, getWorkerUrl, setWorkerUrl } from "maplibre-gl";

import {
  MigrationDirectionsRenderer,
  MigrationDirectionsService,
  MigrationDistanceMatrixService,
  TravelMode,
  UnitSystem,
  DistanceMatrixElementStatus,
  DistanceMatrixStatus,
  MigrationDirectionalLocation,
  MigrationRoute,
  MigrationRouteLeg,
  MigrationRouteLegStep,
  MigrationRouteMatrix,
  MigrationRouteMatrixItem,
  MigrationRouteMatrixItemError,
  MigrationRouteMatrixRow,
  PolylineQuality,
  RouteMatrixItemCondition,
  RoutingPreference,
  TrafficModel,
  TransitRoutePreference,
} from "./directions";
import { MigrationGeocoder } from "./geocoder";
import {
  Animation,
  CollisionBehavior,
  ColorScheme,
  Containment,
  DirectionsStatus,
  ExtraGeocodeComputation,
  FeatureType,
  GeocoderLocationType,
  GeocoderStatus,
  MapsNetworkErrorEndpoint,
  MapTypeControlStyle,
  MapTypeId,
  MaxZoomStatus,
  MigrationCircle,
  MigrationControlPosition,
  MigrationLatLng,
  MigrationLatLngAltitude,
  MigrationLatLngBounds,
  MigrationMapsNetworkError,
  MigrationMapsRequestError,
  MigrationMapsServerError,
  MigrationMVCObject,
  MigrationPoint,
  MigrationSize,
  PlacesServiceStatus,
  RenderingType,
  SpatialRelationship,
  StrokePosition,
  SymbolPath,
  VehicleType,
} from "./common";
import {
  MigrationInfoWindow,
  MigrationMap,
  MigrationMarker,
  MigrationPinElement,
  MigrationPolygon,
  MigrationPolyline,
  MigrationRectangle,
  MigrationTrafficLayer,
  MigrationTransitLayer,
} from "./maps";
import {
  AddressComponent,
  BusinessStatus,
  EVConnectorType,
  FuelType,
  MigrationAutocomplete,
  MigrationAutocompleteService,
  MigrationAutocompleteSessionToken,
  MigrationAutocompleteSuggestion,
  MigrationFormattableText,
  MigrationPlace,
  MigrationPlacePrediction,
  MigrationPlacesService,
  MigrationSearchBox,
  MigrationStringRange,
  OpeningHours,
  OpeningHoursPeriod,
  OpeningHoursPoint,
  PlusCode,
  PriceLevel,
  RankBy,
  SearchByTextRankPreference,
  SearchNearbyRankPreference,
} from "./places";
import { addListener, addListenerOnce, removeListener } from "./events";
import { MigrationEncoding, MigrationSpherical, MigrationPoly } from "./geometry";
import { PACKAGE_VERSION } from "./version";

// Dynamically load the MapLibre and MapLibre Geocoder stylesheets so that our migration SDK is the only thing our users need to import
// Without this, many MapLibre rendering features won't work (e.g. markers and info windows won't be visible)
// Also the MapLibre Geocoder input field won't function properly
const maplibreStyle = document.createElement("link");
maplibreStyle.setAttribute("rel", "stylesheet");
maplibreStyle.setAttribute("href", "https://cdn.jsdelivr.net/npm/maplibre-gl@6.11.2/dist/maplibre-gl.css");
document.head.appendChild(maplibreStyle);
const maplibreGeocoderStyle = document.createElement("link");
maplibreGeocoderStyle.setAttribute("rel", "stylesheet");
maplibreGeocoderStyle.setAttribute(
  "href",
  "https://cdn.jsdelivr.net/npm/@aws/amazon-location-for-maplibre-gl-geocoder@2.x/dist/amazon-location-for-mlg-styles.css",
);
document.head.appendChild(maplibreGeocoderStyle);

// Top-level entry point that initializes the migration SDK (e.g. populates the Google APIs)
const migrationInit = async function (apiKey: string, region?: string, postMigrationCallback?: string) {
  // The region is optional (us-west-2 by default)
  const defaultRegion = "us-west-2";
  region = region || defaultRegion;

  // Pass our region and API key to our Migration Map class so that it can build the style URL
  MigrationMap.prototype._apiKey = apiKey;
  MigrationMap.prototype._region = region;

  // Create an authentication helper instance using an API key
  const authHelper = await withAPIKey(apiKey);

  const placesClient = new GeoPlacesClient({
    region: region, // Region containing Amazon Location resource
    customUserAgent: `migration-sdk-${PACKAGE_VERSION}`, // Append tag with SDK version to the default user agent
    ...authHelper.getClientConfig(), // Configures the client to use API keys when making supported requests
  });

  const routesClient = new GeoRoutesClient({
    region: region, // Region containing Amazon Location resource
    customUserAgent: `migration-sdk-${PACKAGE_VERSION}`, // Append tag with SDK version to the default user agent
    ...authHelper.getClientConfig(), // Configures the client to use API keys when making supported requests
  });

  // Pass our GeoPlaces/Routes clients to our migration services
  MigrationAutocomplete.prototype._client = placesClient;
  MigrationAutocompleteService.prototype._client = placesClient;
  MigrationAutocompleteSuggestion._client = placesClient;
  MigrationGeocoder.prototype._client = placesClient;
  MigrationPlace._client = placesClient;
  MigrationPlacesService.prototype._client = placesClient;
  MigrationSearchBox.prototype._client = placesClient;
  MigrationDirectionsService.prototype._client = routesClient;
  MigrationDistanceMatrixService.prototype._client = routesClient;
  MigrationRoute._client = routesClient;
  MigrationRouteMatrix._client = routesClient;

  // Additionally, we need to create a places service for our directions service and distance matrix
  // service to use, since it can optionally be passed source/destinations that are string queries
  // instead of actual LatLng coordinates.
  // We also need to create a places service for the Geocoder, which will use it for the
  // address and placeId geocode requests.
  // Constructing it here and passing it in will make sure
  // it is already configured with the appropriate client.
  MigrationDirectionsService.prototype._placesService = new MigrationPlacesService();
  MigrationDistanceMatrixService.prototype._placesService = new MigrationPlacesService();
  MigrationGeocoder.prototype._placesService = new MigrationPlacesService();
  MigrationRoute._placesService = new MigrationPlacesService();
  MigrationRouteMatrix._placesService = new MigrationPlacesService();

  // Create the Google Maps namespace with our migration classes
  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  (window as any).google = {
    maps: {
      Circle: MigrationCircle,
      LatLng: MigrationLatLng,
      LatLngAltitude: MigrationLatLngAltitude,
      LatLngBounds: MigrationLatLngBounds,
      MapsNetworkError: MigrationMapsNetworkError,
      MapsNetworkErrorEndpoint: MapsNetworkErrorEndpoint,
      MapsRequestError: MigrationMapsRequestError,
      MapsServerError: MigrationMapsServerError,
      Point: MigrationPoint,
      Size: MigrationSize,
      SymbolPath: SymbolPath,

      ColorScheme: ColorScheme,
      FeatureType: FeatureType,
      Map: MigrationMap,
      MapTypeControlStyle: MapTypeControlStyle,
      MapTypeId: MapTypeId,
      MaxZoomStatus: MaxZoomStatus,
      RenderingType: RenderingType,
      StrokePosition: StrokePosition,
      Animation: Animation,
      CollisionBehavior: CollisionBehavior,
      Marker: MigrationMarker,
      marker: {
        AdvancedMarkerElement: MigrationMarker,
        PinElement: MigrationPinElement,
      },
      InfoWindow: MigrationInfoWindow,
      ControlPosition: MigrationControlPosition,
      Polygon: MigrationPolygon,
      Polyline: MigrationPolyline,
      Rectangle: MigrationRectangle,

      DirectionsRenderer: MigrationDirectionsRenderer,
      DirectionsService: MigrationDirectionsService,
      DistanceMatrixService: MigrationDistanceMatrixService,
      DirectionsStatus: DirectionsStatus,
      TrafficModel: TrafficModel,
      TransitRoutePreference: TransitRoutePreference,
      TravelMode: TravelMode,
      VehicleType: VehicleType,
      UnitSystem: UnitSystem,
      DistanceMatrixElementStatus: DistanceMatrixElementStatus,
      DistanceMatrixStatus: DistanceMatrixStatus,

      routes: {
        DirectionalLocation: MigrationDirectionalLocation,
        PolylineQuality: PolylineQuality,
        Route: MigrationRoute,
        RouteLeg: MigrationRouteLeg,
        RouteLegStep: MigrationRouteLegStep,
        RouteMatrix: MigrationRouteMatrix,
        RouteMatrixItem: MigrationRouteMatrixItem,
        RouteMatrixItemCondition: RouteMatrixItemCondition,
        RouteMatrixItemError: MigrationRouteMatrixItemError,
        RouteMatrixRow: MigrationRouteMatrixRow,
        RoutingPreference: RoutingPreference,
      },

      Containment: Containment,
      ExtraGeocodeComputation: ExtraGeocodeComputation,
      Geocoder: MigrationGeocoder,
      GeocoderLocationType: GeocoderLocationType,
      GeocoderStatus: GeocoderStatus,
      SpatialRelationship: SpatialRelationship,

      MVCObject: MigrationMVCObject,

      TrafficLayer: MigrationTrafficLayer,
      TransitLayer: MigrationTransitLayer,

      places: {
        AddressComponent: AddressComponent,
        Autocomplete: MigrationAutocomplete,
        AutocompleteService: MigrationAutocompleteService,
        AutocompleteSessionToken: MigrationAutocompleteSessionToken,
        AutocompleteSuggestion: MigrationAutocompleteSuggestion,
        BusinessStatus: BusinessStatus,
        EVConnectorType: EVConnectorType,
        FormattableText: MigrationFormattableText,
        FuelType: FuelType,
        OpeningHours: OpeningHours,
        OpeningHoursPeriod: OpeningHoursPeriod,
        OpeningHoursPoint: OpeningHoursPoint,
        Place: MigrationPlace,
        PlacePrediction: MigrationPlacePrediction,
        PlacesService: MigrationPlacesService,
        PlacesServiceStatus: PlacesServiceStatus,
        PlusCode: PlusCode,
        PriceLevel: PriceLevel,
        RankBy: RankBy,
        SearchBox: MigrationSearchBox,
        SearchByTextRankPreference: SearchByTextRankPreference,
        SearchNearbyRankPreference: SearchNearbyRankPreference,
        StringRange: MigrationStringRange,
      },

      event: {
        addListener: addListener,
        addListenerOnce: addListenerOnce,
        removeListener: removeListener,
      },

      geometry: {
        encoding: MigrationEncoding,
        spherical: MigrationSpherical,
        poly: MigrationPoly,
      },

      // Handle dynamic imports, e.g. const { Map } = await google.maps.importLibrary("maps");
      importLibrary: (library) => {
        return new Promise((resolve) => {
          switch (library) {
            case "core":
              resolve({
                ColorScheme: ColorScheme,
                ControlPosition: MigrationControlPosition,
                LatLng: MigrationLatLng,
                LatLngAltitude: MigrationLatLngAltitude,
                LatLngBounds: MigrationLatLngBounds,
                MapsNetworkError: MigrationMapsNetworkError,
                MapsNetworkErrorEndpoint: MapsNetworkErrorEndpoint,
                MapsRequestError: MigrationMapsRequestError,
                MapsServerError: MigrationMapsServerError,
                MVCObject: MigrationMVCObject,
                Point: MigrationPoint,
                Size: MigrationSize,
                SymbolPath: SymbolPath,
                event: {
                  addListener: addListener,
                  addListenerOnce: addListenerOnce,
                  removeListener: removeListener,
                },
              });
              break;

            case "geocoding":
              resolve({
                Containment: Containment,
                ExtraGeocodeComputation: ExtraGeocodeComputation,
                Geocoder: MigrationGeocoder,
                GeocoderLocationType: GeocoderLocationType,
                GeocoderStatus: GeocoderStatus,
                SpatialRelationship: SpatialRelationship,
              });
              break;

            case "maps":
              resolve({
                Circle: MigrationCircle,
                FeatureType: FeatureType,
                InfoWindow: MigrationInfoWindow,
                Map: MigrationMap,
                MapTypeControlStyle: MapTypeControlStyle,
                MapTypeId: MapTypeId,
                MaxZoomStatus: MaxZoomStatus,
                Point: MigrationPoint,
                Polygon: MigrationPolygon,
                Polyline: MigrationPolyline,
                Rectangle: MigrationRectangle,
                RenderingType: RenderingType,
                Size: MigrationSize,
                StrokePosition: StrokePosition,
                TrafficLayer: MigrationTrafficLayer,
                TransitLayer: MigrationTransitLayer,
              });
              break;

            case "places":
              resolve({
                AddressComponent: AddressComponent,
                Autocomplete: MigrationAutocomplete,
                AutocompleteService: MigrationAutocompleteService,
                AutocompleteSessionToken: MigrationAutocompleteSessionToken,
                AutocompleteSuggestion: MigrationAutocompleteSuggestion,
                BusinessStatus: BusinessStatus,
                Containment: Containment,
                EVConnectorType: EVConnectorType,
                FormattableText: MigrationFormattableText,
                FuelType: FuelType,
                Place: MigrationPlace,
                PlacePrediction: MigrationPlacePrediction,
                PlacesService: MigrationPlacesService,
                PlacesServiceStatus: PlacesServiceStatus,
                OpeningHours: OpeningHours,
                OpeningHoursPeriod: OpeningHoursPeriod,
                OpeningHoursPoint: OpeningHoursPoint,
                PlusCode: PlusCode,
                PriceLevel: PriceLevel,
                RankBy: RankBy,
                SearchBox: MigrationSearchBox,
                SearchByTextRankPreference: SearchByTextRankPreference,
                SearchNearbyRankPreference: SearchNearbyRankPreference,
                SpatialRelationship: SpatialRelationship,
                StringRange: MigrationStringRange,
              });
              break;

            case "routes":
              resolve({
                DirectionsRenderer: MigrationDirectionsRenderer,
                DirectionsService: MigrationDirectionsService,
                DistanceMatrixService: MigrationDistanceMatrixService,
                DirectionsStatus: DirectionsStatus,
                TrafficModel: TrafficModel,
                TransitRoutePreference: TransitRoutePreference,
                TravelMode: TravelMode,
                VehicleType: VehicleType,
                DistanceMatrixElementStatus: DistanceMatrixElementStatus,
                DistanceMatrixStatus: DistanceMatrixStatus,
                DirectionalLocation: MigrationDirectionalLocation,
                PolylineQuality: PolylineQuality,
                Route: MigrationRoute,
                RouteLeg: MigrationRouteLeg,
                RouteLegStep: MigrationRouteLegStep,
                RouteMatrix: MigrationRouteMatrix,
                RouteMatrixItem: MigrationRouteMatrixItem,
                RouteMatrixItemCondition: RouteMatrixItemCondition,
                RouteMatrixItemError: MigrationRouteMatrixItemError,
                RouteMatrixRow: MigrationRouteMatrixRow,
                RoutingPreference: RoutingPreference,
              });
              break;

            case "marker":
              resolve({
                AdvancedMarkerElement: MigrationMarker,
                Animation: Animation,
                CollisionBehavior: CollisionBehavior,
                Marker: MigrationMarker,
                PinElement: MigrationPinElement,
                Point: MigrationPoint,
                Size: MigrationSize,
              });
              break;

            case "geometry":
              resolve({
                encoding: MigrationEncoding,
                spherical: MigrationSpherical,
                poly: MigrationPoly,
              });
              break;

            default:
              console.error(`Unsupported library: ${library}`);
              resolve({});
              break;
          }
        });
      },
    },
  };

  // Invoke the optional postMigrationCallback, which is a string passed in that corresponds to the
  // name of a function stored at the global window scope
  if (postMigrationCallback) {
    window[postMigrationCallback]();
  }
};

// If our script was imported in browser, then parse URL params from the query string this script was imported
// with so we can retrieve params (e.g. API key)
const currentScript = document.currentScript as HTMLScriptElement;
if (currentScript) {
  const currentScriptSrc = currentScript.src;
  const queryString = currentScriptSrc.substring(currentScriptSrc.indexOf("?"));
  const urlParams = new URLSearchParams(queryString);

  // API key is required to be passed in, so if it's not we need to log an error and bail out
  const apiKey = urlParams.get("apiKey");

  // Optional, the region to be used
  const region = urlParams.get("region");

  // Optional, will invoke after migrationInit has finished executing
  const postMigrationCallback = urlParams.get("callback");

  migrationInit(apiKey, region, postMigrationCallback);
}

export interface LoaderOptions {
  apiKey: string;
  region?: string;
  /**
   * URL of the MapLibre GL JS worker script (`maplibre-gl-worker.mjs`). MapLibre v6 can't find its worker file once a
   * bundler (Vite, webpack, esbuild, Rollup) has bundled it. If you don't set this, the Loader keeps a worker URL your
   * app already set with MapLibre's `setWorkerUrl()`, and otherwise uses the worker for the exact bundled MapLibre
   * version from the jsDelivr CDN. Set this to serve the worker yourself, e.g. to avoid the CDN or a `worker-src blob:`
   * CSP directive. With Vite, `import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"`.
   */
  workerUrl?: string;
}

// Mimic the @googlemaps/js-api-loader interface so that users can also import google
// through a typical module import
export class Loader {
  #apiKey: string;
  #region: string;

  constructor({ apiKey, region, workerUrl }: LoaderOptions) {
    this.#apiKey = apiKey;
    this.#region = region;

    if (workerUrl) {
      setWorkerUrl(workerUrl);
    } else if (!getWorkerUrl()) {
      // Keep a worker URL the app already set with MapLibre's own setWorkerUrl()
      setWorkerUrl(`https://cdn.jsdelivr.net/npm/maplibre-gl@${getVersion()}/dist/maplibre-gl-worker.mjs`);
    }
  }

  // One of two ways the @googlemaps/js-api-loader loads the Google APIs, which follows their importLibrary
  // pattern where you return a Promise to dynamically import a specific library, so we just need to
  // initialize our migration SDK and then return the existing importLibrary Promise
  async importLibrary(name: string) {
    await migrationInit(this.#apiKey, this.#region);
    return window.google.maps.importLibrary(name);
  }

  // The other way is to just load everything into the top level google namespace
  load() {
    return new Promise((resolve) => {
      migrationInit(this.#apiKey, this.#region).then(() => {
        resolve(window.google);
      });
    });
  }
}

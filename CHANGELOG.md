# 2.1.1

### ✨ Features and improvements

- Bumped development dependencies `semver` and `vite` [#247](https://github.com/aws-geospatial/amazon-location-migration/pull/247), [#248](https://github.com/aws-geospatial/amazon-location-migration/pull/248)

# 2.1.0

### ✨ Features and improvements

- **Routes library**: Added `Route.computeRoutes` and `RouteMatrix.computeRouteMatrix`, which replace the `DirectionsService` and `DistanceMatrixService` that Google deprecated in February 2026. Includes `Route.createPolylines()` and `Route.createWaypointAdvancedMarkers()`. See [routes](documentation/routes.md) for supported options
- **Autocomplete data API**: Added `AutocompleteSuggestion.fetchAutocompleteSuggestions` and `AutocompleteSessionToken`, with `PlacePrediction.toPlace()` returning a `Place`
- **Shapes and markers**: Added `Polygon` (including holes), `Rectangle` and `PinElement`. Editing and dragging shapes on the map isn't supported; see [polygon](documentation/polygon.md) for a recommended alternative
- **Errors**: Added `MapsRequestError`, `MapsServerError`, `MapsNetworkError` and `MapsNetworkErrorEndpoint`. Amazon Location errors are now converted to the matching Google error, with a Google status `code` and `endpoint`
- **Enums**: Added 22 Google enums, including `BusinessStatus`, `PriceLevel`, `RankBy`, `TrafficModel`, `SymbolPath` and `CollisionBehavior`, so code that references them no longer fails. See the support table notes for which values take effect
- Added `routes`, `routeMatrix`, `autocompleteData` and `shapes` examples

### Changes in behavior

- Promise-based APIs now reject with a `MapsRequestError`, `MapsServerError` or `MapsNetworkError` instead of a plain `{ status }` object. The `status` property is still set. `Place` methods report Google's RPC-style codes (for example `INVALID_ARGUMENT`), matching Google
- Callback-based services now report specific statuses such as `REQUEST_DENIED` and `OVER_QUERY_LIMIT` instead of always `UNKNOWN_ERROR`

### 🐛 Bug fixes

- `AdvancedMarkerElement` now supports the `map` property, so `marker.map = null` removes the marker

# 2.0.0

### Security and compatibility

- Updated `maplibre-gl` from 5.5.0 to 6.11.2 to resolve CVE-2026-85061 / GHSA-jrc7-96c5-q579, a critical XSS sanitizer bypass in `DOM.sanitize()`
- The SDK is now published as ES modules only; CommonJS `require()` is no longer supported
- MapLibre GL JS 6 requires a browser with WebGL2
- Added the separate MapLibre worker files and a `workerUrl` option; self-hosted installations must copy both worker files, and cross-origin workers require `worker-src blob:` in the Content Security Policy
- Updated development and transitive dependencies to resolve additional security vulnerabilities

# 1.4.0

### ✨ Features and improvements

- **Transit Routing**: Added support for `TravelMode.TRANSIT` in `DirectionsRequest`, leveraging Amazon Location's [new public transit routing](https://aws.amazon.com/about-aws/whats-new/2026/06/amazon-location-service/amazon-location-new-public-transit-intermodal-routing/). Includes `transitOptions.modes` mapping, rich `transit_details` on each step, and an updated advanced demo showcasing transit routes
- Updated `@aws-sdk/client-geo-routes`, `@aws-sdk/client-geo-places`, and `@aws-sdk/client-geo-maps` to `^3.1063.0`

# 1.3.1

### ✨ Features and improvements

- Security: Updated dependencies to resolve vulnerabilities:
  - `postcss` - updated from 8.5.3 to 8.5.12
  - `fast-xml-parser` - updated from 5.5.8 to 5.7.2
  - `protocol-buffers-schema` - updated from 3.6.0 to 3.6.1

# 1.3.0

### ✨ Features and improvements

- **Map Styles**: Extended map style support for additional style/query parameter combinations:
  - Color scheme support now available for Hybrid and Satellite map styles (previously Standard only)
  - Traffic layer and travel mode support now available for Hybrid map style (previously Standard only)
- Security: Updated `vite` dev dependency to resolve [security vulnerability](https://github.com/aws-geospatial/amazon-location-migration/security/dependabot/80)

# 1.2.0

### ✨ Features and improvements

- **Geometry Library**: Added full implementation of `google.maps.geometry` namespace including:
  - Encoding utilities for polylines using the `@aws/polyline` library
  - Spherical geometry calculations
  - Polygon/polyline utilities
- **Polyline Class**: Added complete support for `google.maps.Polyline` class with rendering, styling, and path manipulation
- **Marker Improvements**: Fixed anchor offset calculation to properly align markers with MapLibre's center-based positioning
- Added React-based delivery dashboard example demonstrating real-world usage patterns
- Restructured examples directory for better organization
- Fixed import instructions for migration SDK when using js-api-loader
- Security: Updated dependencies to resolve multiple vulnerabilities:
  - `fast-xml-parser` - DoS vulnerability ([GHSA-37qj-frw5-hhjh](https://github.com/advisories/GHSA-37qj-frw5-hhjh))
  - `picomatch` - [CVE-2026-33671](https://nvd.nist.gov/vuln/detail/CVE-2026-33671) and [CVE-2026-33672](https://nvd.nist.gov/vuln/detail/CVE-2026-33672)
  - `brace-expansion` - ReDoS vulnerability ([GHSA-f886-m6hf-6m8v](https://github.com/advisories/GHSA-f886-m6hf-6m8v))
  - `flatted` - Prototype pollution ([CWE-1321](https://cwe.mitre.org/data/definitions/1321.html))
  - `yaml` - Stack overflow vulnerability

# 1.1.0

### ✨ Features and improvements

- Added support for `TERRAIN` map type
- Added support for `google.maps.TrafficLayer` and `google.maps.TransitLayer`
- Updated dependency version to resolve [security vulnerability](https://github.com/aws-geospatial/amazon-location-migration/security/dependabot/23)

# 1.0.2

### ✨ Features and improvements

- Updated dependency versions which resolve security vulnerabilities
- Vulnerability links:
  - https://github.com/aws-geospatial/amazon-location-migration/security/dependabot/22
  - https://github.com/aws-geospatial/amazon-location-migration/security/dependabot/21

# 1.0.1

- Several dependency version updates

# 1.0.0

### ✨ Features and improvements

- Added support for Enhanced Places, Routes, and Maps Capabilities. The extended support includes, but is not limited to:
  - **Places** - Added support for [Search Nearby](https://developers.google.com/maps/documentation/javascript/reference/place#Place.searchNearby), [Geocode](https://developers.google.com/maps/documentation/javascript/reference/geocoder#Geocoder.geocode), and [Find Place from Phone Number](https://developers.google.com/maps/documentation/javascript/reference/places-service#PlacesService.findPlaceFromPhoneNumber) APIs. Also enhanced all place results with details such as opening hours and contact information.
  - **Routes** - Added support for providing alternate routes, step-by-step instructions, and optimizing waypoints
  - **Maps** - Added support for Google's hybrid map type, light/dark color scheme modes, and navigation + fullscreen controls
- See [Supported APIs documentation](documentation/supportedLibraries.md) for a more detailed account of supported Google APIs and fields

# 0.9.0

### ✨ Features and improvements

- Initial release of Migration SDK

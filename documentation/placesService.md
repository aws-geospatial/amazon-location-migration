## Supported Google APIs - PlacesService

### [PlacesService class](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/places-service#PlacesService)

| [Methods](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/places-service#PlacesService-Methods)                                   | Supported          | Notes                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------ |
| [findPlaceFromPhoneNumber](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/places-service#PlacesService.findPlaceFromPhoneNumber) | :white_check_mark: | `PlaceResult` has [limitations](placeResult.md). |
| [findPlaceFromQuery](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/places-service#PlacesService.findPlaceFromQuery)             | :white_check_mark: | `PlaceResult` has [limitations](placeResult.md). |
| [getDetails](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/places-service#PlacesService.getDetails)                             | :white_check_mark: | `PlaceResult` has [limitations](placeResult.md)  |
| [nearbySearch](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/places-service#PlacesService.nearbySearch)                         | :white_check_mark: | `PlaceResult` has [limitations](placeResult.md)  |
| [textSearch](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/places-service#PlacesService.textSearch)                             | :white_check_mark: | `PlaceResult` has [limitations](placeResult.md). |

### Errors

When an Amazon Location request fails, `PlacesService` callbacks get the `PlacesServiceStatus` that matches the error (e.g. `INVALID_REQUEST`, `REQUEST_DENIED`, `NOT_FOUND` or `OVER_QUERY_LIMIT`) instead of always `UNKNOWN_ERROR`. See the [full mapping](directions.md#errors).

## Supported Google APIs - Geocoder

### [Geocoder class](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#Geocoder)

| [Methods](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#Geocoder-Methods) | Supported          | Notes                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------- |
| [geocode](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#Geocoder.geocode) | :white_check_mark: | `GeocoderRequest` limitations noted [below](#geocoderrequest-interface) |

### [GeocoderRequest interface](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest)

| [Properties](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest-Properties)                       | Supported          | Notes |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ | ----- |
| [address](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.address)                             | :white_check_mark: |       |
| [bounds](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.bounds)                               | :white_check_mark: |       |
| [componentRestrictions](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.componentRestrictions) | :x:                |       |
| [extraComputations](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.extraComputations)         | :x:                |       |
| [fulfillOnZeroResults](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.fulfillOnZeroResults)   | :x:                |       |
| [language](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.language)                           | :white_check_mark: |       |
| [location](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.location)                           | :white_check_mark: |       |
| [placeId](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.placeId)                             | :white_check_mark: |       |
| [region](https://developers-dot-devsite-v2-prod.appspot.com/maps/documentation/javascript/reference/geocoder#GeocoderRequest.region)                               | :x:                |       |

### Errors

When an Amazon Location request fails, `Geocoder.geocode` rejects with a `MapsRequestError` (client errors and throttling), `MapsServerError` (server errors) or `MapsNetworkError` (no response), with a `GeocoderStatus` `code` and the `GEOCODER_GEOCODE` endpoint, and passes the same `GeocoderStatus` to the callback. A place ID that isn't found gives `ZERO_RESULTS`, and no response gives `ERROR`. See the [full mapping](directions.md#errors).

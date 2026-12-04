## Supported Google APIs - Polygon and Rectangle

Both shapes are drawn on the MapLibre map as a GeoJSON source with a fill layer and an outline layer, the same way as [Circle](circle.md). They are available as `google.maps.Polygon` and `google.maps.Rectangle`, and from `importLibrary("maps")`.

### [Polygon class](https://developers.google.com/maps/documentation/javascript/reference/polygon#Polygon)

| [Methods](https://developers.google.com/maps/documentation/javascript/reference/polygon#Polygon-Methods) | Supported          | Notes                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| getDraggable                                                                                             | :white_check_mark: | Returns the stored value. Dragging on the map is not supported.                                                                                                                |
| getEditable                                                                                              | :white_check_mark: | Returns the stored value. Editing on the map is not supported.                                                                                                                 |
| getMap                                                                                                   | :white_check_mark: |                                                                                                                                                                                |
| getPath                                                                                                  | :white_check_mark: | Returns an MVCArray-like object (`getArray`, `getAt`, `getLength`, `forEach`, `push`, `pop`, `insertAt`, `removeAt`, `setAt`, `clear`). Changes through it redraw the polygon. |
| getPaths                                                                                                 | :white_check_mark: | Returns an MVCArray-like object of paths (`getArray`, `getAt`, `getLength`, `forEach`)                                                                                         |
| getVisible                                                                                               | :white_check_mark: |                                                                                                                                                                                |
| setDraggable                                                                                             | :x:                | Stored only. Dragging on the map is not supported. See [Interactive editing](#interactive-editing).                                                                            |
| setEditable                                                                                              | :x:                | Stored only. Editing on the map is not supported. See [Interactive editing](#interactive-editing).                                                                             |
| setMap                                                                                                   | :white_check_mark: |                                                                                                                                                                                |
| setOptions                                                                                               | :white_check_mark: |                                                                                                                                                                                |
| setPath                                                                                                  | :white_check_mark: |                                                                                                                                                                                |
| setPaths                                                                                                 | :white_check_mark: | Accepts one path or an array of paths (as arrays or MVCArrays). The first path is the outer ring and the others are holes. Paths with fewer than 3 points are not drawn.       |
| setVisible                                                                                               | :white_check_mark: |                                                                                                                                                                                |

| [PolygonOptions](https://developers.google.com/maps/documentation/javascript/reference/polygon#PolygonOptions) | Supported          | Notes                                                             |
| -------------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------- |
| clickable                                                                                                      | :white_check_mark: | Stored only, since events are not supported                       |
| draggable                                                                                                      | :x:                | Stored only. See `setDraggable`.                                  |
| editable                                                                                                       | :x:                | Stored only. See `setEditable`.                                   |
| fillColor                                                                                                      | :white_check_mark: |                                                                   |
| fillOpacity                                                                                                    | :white_check_mark: |                                                                   |
| geodesic                                                                                                       | :white_check_mark: | Stored only. Edges are always drawn as straight lines on the map. |
| map                                                                                                            | :white_check_mark: |                                                                   |
| paths                                                                                                          | :white_check_mark: |                                                                   |
| strokeColor                                                                                                    | :white_check_mark: |                                                                   |
| strokeOpacity                                                                                                  | :white_check_mark: |                                                                   |
| strokeWeight                                                                                                   | :white_check_mark: |                                                                   |
| visible                                                                                                        | :white_check_mark: |                                                                   |
| zIndex                                                                                                         | :white_check_mark: | Stored only. Layers are drawn in the order they are added.        |
| strokePosition                                                                                                 | :x:                | Always drawn centered on the edge                                 |

| [Events](https://developers.google.com/maps/documentation/javascript/reference/polygon#Polygon-Events) | Supported | Notes |
| ------------------------------------------------------------------------------------------------------ | --------- | ----- |
| All events (click, drag, mouse events, etc.)                                                           | :x:       |       |

### [Rectangle class](https://developers.google.com/maps/documentation/javascript/reference/polygon#Rectangle)

| [Methods](https://developers.google.com/maps/documentation/javascript/reference/polygon#Rectangle-Methods) | Supported          | Notes                                                                                               |
| ---------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------- |
| getBounds                                                                                                  | :white_check_mark: |                                                                                                     |
| getDraggable                                                                                               | :white_check_mark: | Returns the stored value. Dragging on the map is not supported.                                     |
| getEditable                                                                                                | :white_check_mark: | Returns the stored value. Editing on the map is not supported.                                      |
| getMap                                                                                                     | :white_check_mark: |                                                                                                     |
| getVisible                                                                                                 | :white_check_mark: |                                                                                                     |
| setBounds                                                                                                  | :white_check_mark: | Accepts `LatLngBounds` or `LatLngBoundsLiteral`                                                     |
| setDraggable                                                                                               | :x:                | Stored only. Dragging on the map is not supported. See [Interactive editing](#interactive-editing). |
| setEditable                                                                                                | :x:                | Stored only. Editing on the map is not supported. See [Interactive editing](#interactive-editing).  |
| setMap                                                                                                     | :white_check_mark: |                                                                                                     |
| setOptions                                                                                                 | :white_check_mark: | Same style options as `PolygonOptions`, plus `bounds`                                               |
| setVisible                                                                                                 | :white_check_mark: |                                                                                                     |

| [Events](https://developers.google.com/maps/documentation/javascript/reference/polygon#Rectangle-Events) | Supported | Notes |
| -------------------------------------------------------------------------------------------------------- | --------- | ----- |
| All events (bounds_changed, click, drag, mouse events, etc.)                                             | :x:       |       |

### Interactive editing

The SDK does not support editing or dragging polygons and rectangles on the map. For interactive editing, use [Terra Draw](https://github.com/JamesLMilner/terra-draw). It has adapters for both the Google Maps JavaScript API and MapLibre GL JS, so your editing code can move over unchanged. We verified terra-draw 1.40.0 with terra-draw-maplibre-gl-adapter 1.5.0 on maplibre-gl 6.11.2: vertex drag, shape drag, inserting a vertex from a midpoint, and drawing new polygons all work.

Terra Draw inserts a vertex when you click a midpoint. Google Maps inserts one when you drag a midpoint.

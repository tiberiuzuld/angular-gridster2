### Options

| Option            | Description                                                                                                                                                             | Type    | Default |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------- |
| allowMultiLayer   | allow items show in layers                                                                                                                                              | Boolean | false   |
| defaultLayerIndex | default layer index of an item in gridster                                                                                                                              | Number  | 0       |
| maxLayerIndex     | max layer index of an item in gridster                                                                                                                                  | Number  | 2       |
| baseLayerIndex    | z-index of the lowest layer. An item gets the z-index `baseLayerIndex + 2 * layerIndex`, and one more while it is dragged or resized, so it stays below the layer above | Number  | 1       |

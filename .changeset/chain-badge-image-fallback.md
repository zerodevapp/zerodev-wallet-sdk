---
'@zerodev/react-ui': patch
---

`InfoCard` and `TokenSummary` no longer draw the chain badge when its image
fails to load. Before, the browser's broken-image glyph showed in its place.

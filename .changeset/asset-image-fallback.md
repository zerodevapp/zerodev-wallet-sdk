---
'@zerodev/react-ui': patch
---

`InfoCard` accepts an `imageFallback` node, drawn in the image tile when `imageSource` is absent or fails to load. `TokenSummary` draws its `tokenFallback` when `tokenLogoUrl` fails to load, not only when it is absent. `TokenSummary` also accepts `primarySize` (`'h1' | 'h2' | 'h3'`, default `'h1'`) for a headline that is too long for the largest size.

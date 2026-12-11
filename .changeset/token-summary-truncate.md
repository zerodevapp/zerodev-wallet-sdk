---
'@zerodev/react-ui': patch
---

`TokenSummary` truncates a headline or secondary line that is wider than the
card instead of overflowing it. `InfoCard` does the same for its title and
subtitle when given `truncate`. A long headline wraps to a second line before it is clipped. `TokenSummary` accepts a `tokenFallback` node for the tile when there is no logo.

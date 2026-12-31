---
'@zerodev/react-ui': patch
---

fix: `Pill` keeps the role and key handling of a host that renders it through `asChild`, such as a
Radix `SelectTrigger`. Keyboard users can now open and move through a pill-triggered dropdown.

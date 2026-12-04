---
name: Sass module emission
description: Keep layered USWDS compilation from repeating shared dependency CSS.
---

When placing multiple Sass component packages into one CSS cascade layer, forward the packages from one aggregate module and load that aggregate once.

**Why:** Repeated `meta.load-css()` calls for overlapping modules can emit shared dependency CSS repeatedly. With the installed Dart Sass, this repeated font declarations many times even though the build succeeded. The Sass documentation defines this mixin in terms of `meta.css()`, which emits CSS even when previously included.

**How to apply:** Keep the selected packages explicit, preserve their complete accessibility states, and check that shared font declarations are not duplicated. Do not compensate for duplication by hiding build warnings.

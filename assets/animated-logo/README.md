# Rays Foundation — Animated Logo

Clean vector trace of the original Rays logo (`../logo.png`) paired with a calm, Windows-inspired CSS startup animation.

## Files

- `rays-logo.svg` — Resolution-independent vector mark (`viewBox="0 0 1000 1000"`, `fill="currentColor"`).
- `animated-logo.css` — Pure CSS keyframes for dark and light themes with `prefers-reduced-motion` support.
- `animated-logo.html` — Standalone preview page (open directly in any browser to preview, replay, loop, or toggle theme).

## Reuse in another project

1. Copy `rays-logo.svg` and `animated-logo.css` into your project.
2. Link `animated-logo.css` in your `<head>`.
3. Place the markup anywhere you want a splash screen or loader:

```html
<div class="rays-splash">
  <div class="rays-logo-stage">
    <!-- inline contents of rays-logo.svg with class="rays-logo-mark" -->
  </div>
  <span class="rays-logo-wordmark">rays.foundation</span>
  <div class="rays-logo-progress" aria-hidden="true">
    <span class="rays-logo-progress-bar"></span>
  </div>
</div>
```

Add `is-looping` to `.rays-splash` for a continuous loading state, or set `data-theme="light"` on `<html>` for the light palette. Override `--rays-logo-bg`, `--rays-logo-fg`, and `--rays-logo-muted` to match any brand surface.

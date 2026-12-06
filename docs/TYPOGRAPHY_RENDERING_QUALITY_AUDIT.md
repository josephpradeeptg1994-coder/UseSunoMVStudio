# Typography Rendering Quality Audit

## Scope

This work applies only to UseSuno MV Studio on the `pwa-capacitor-dev` branch. It is not related to any standalone HTML studio discussed in another conversation.

The goal is to preserve imported and built-in font fidelity from import through editing, Folia rendering, timeline scrubbing, preview capture, project save/restore, and final export. Fade, reveal, glow, shadow, scale, and other animation effects must not cause avoidable blur, pixelation, weight changes, color shifts, or font substitution.

## Existing implementation observed

- `src/fonts/fonts.ts` defines built-in/Google font loading, local font installation with the FontFace API, and `document.fonts.load()` / `document.fonts.ready` handling.
- `src/components/FontPicker.tsx` supports Google fonts, local font file selection, and installed-font discovery through `queryLocalFonts()` when available.
- `src/App.tsx` accepts `.ttf`, `.otf`, `.woff`, and `.woff2` files, derives the family label from the filename, installs the font, and stores a local font Blob in project assets. Project save/export can optionally include the local font file.
- `src/components/FoliaStage.tsx` transfers local font bytes to the isolated Folia iframe through the `verse:font` message.
- `src/folia/cssSnapshot.ts` snapshots styled text through SVG `foreignObject` rasterization. The text-unit path computes pixel dimensions from logical dimensions multiplied by a supplied scale. A separate cached-frame path reuses rasterized images.
- `src/folia/compositor.ts` composites captured canvases and DOM foreground layers into an output canvas.
- `src/components/ExportModal.tsx` waits for `ensureProjectFont()` before enabling export and reports font readiness.

These are existing mechanisms, not proof that every font/animation/export combination is currently defect-free. The exact low-quality symptom has not yet been reproduced against a supplied font and device.

## Audit and repair work

### 1. Source font validation
- Inspect actual font bytes and container format; do not trust the filename extension alone.
- Detect unsupported, malformed, restricted, or bitmap-only font data where practical.
- Validate family naming, weight/style metadata, glyph coverage, and fallback behavior.
- Preserve original font bytes. Never silently convert a font to a low-resolution image at import.
- Show a clear import error or warning instead of silently substituting a fallback font.

### 2. Font loading and identity
- Ensure the intended FontFace is loaded before preview measurement, snapshot generation, scrubbing, and export.
- Verify the same family/weight/style is used in the editor, isolated Folia iframe, snapshot renderer, and export path.
- Avoid stale font caches when switching fonts or reopening projects.
- Ensure font transfer to the iframe completes before the renderer reports ready.
- Test local fonts, Google fonts, built-in fonts, and missing-network fallback separately.

### 3. Rasterization and texture fidelity
- Trace the scale supplied to `rasterizeTextUnit()` and confirm it matches output pixel density and target render dimensions.
- Check whether cached text images are ever enlarged beyond their raster resolution.
- Review SVG foreignObject font embedding, image decode completion, Canvas drawImage scaling, and smoothing behavior.
- Keep text edges smooth without changing the source font's intended weight or color.
- Evaluate high-DPI rasterization and safe oversampling, balanced against Android memory/texture limits.
- Avoid blindly increasing all texture sizes; use measured scale and bounded cache/memory policies.

### 4. Animation and compositing
- Test opacity-only fade separately from scale, blur, glow, shadow, filters, and transform animation.
- Verify intermediate animation frames, not only the first and last frame.
- Check premultiplied-alpha/compositing behavior, canvas color handling, texture filtering, and resampling.
- Preserve text sharpness and consistent stroke/weight while opacity changes.
- Verify CSS snapshot cache invalidation when font, text, size, weight, color, style, or scale changes.

### 5. Timeline, preview, and export parity
- Scrub frame-by-frame through reveal/fade animations in both directions.
- Compare paused preview frames with deterministic frame-by-frame export at matching timestamps.
- Compare real-time recording where applicable.
- Confirm no export method silently substitutes a font or raster source.
- Report known capture-path differences instead of claiming pixel-identical output without testing.

### 6. Project persistence and portability
- Save, close, reopen, and import a project containing a local font.
- Test both with and without the optional font inclusion setting.
- Warn clearly when a project references a local font that is not embedded or available.
- Preserve font family metadata and binary association through undo/redo and project migration.

## Regression matrix

Test at minimum:
- Built-in font, Google font, imported TTF, imported OTF, imported WOFF/WOFF2 where supported.
- Regular and heavier weights where the source font provides them.
- Fade in, fade out, reveal, glow, shadow, stroke, scale-up, scale-down.
- Timeline scrub forward/backward, pause, resume, export frame stepping.
- 16:9, 9:16, and 1:1 output ratios.
- Samsung Galaxy A70S / Android 11 and Oppo Reno 10 Pro+.
- Low-memory preview and high-quality export paths.

Acceptance:
- Correct font identity and glyphs; no silent fallback.
- No avoidable pixelation or blur in intermediate frames at the target output resolution.
- Stable weight, shape, and color through opacity animation.
- Preview and export use the same font and composition rules.
- No unbounded texture/cache growth or device freeze on the lower-capability target.

## Implementation rule

Audit first, reproduce second, then fix the responsible layer. Do not replace the Folia renderer or rewrite the typography pipeline without evidence. Preserve the existing 20 animation templates, 7 background choices, upstream notices, AGPL-3.0-only license, and third-party notices.
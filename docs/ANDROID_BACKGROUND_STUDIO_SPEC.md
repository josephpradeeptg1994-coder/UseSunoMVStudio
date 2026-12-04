# Android Studio Extension Requirements

## Product direction

Preserve and extend the original UseSuno MV Studio engine. Do not replace the Folia/Canvas renderer with a visual mockup or a separate lookalike editor. Keep upstream notices, AGPL-3.0-only license, Folia manifest, source-package generation, and third-party notices intact.

Target delivery: installable Android APK, with a responsive PWA build as the web layer and Capacitor as the Android container. Validate actual capabilities on Android 11 / Samsung Galaxy A70S before claiming export compatibility.

## Background Studio: required feature set

The background system must support all three modes together:

1. **Background Library**
- Import and retain multiple local image and video assets in one project.
- Image formats: JPEG/JPG, PNG, WebP, animated GIF.
- Video formats: MP4 and WebM where the device/browser can decode them.
- Show thumbnails, filenames, duration where relevant, and asset type.
- Add, remove, reorder, replace, and reuse assets without re-importing.
- Keep assets local; no automatic upload to a server.
- Persist asset references and binary data safely in the project package and local project store.

2. **Slideshow**
- Build a timed sequence from selected library assets.
- Per-slide duration, order, transition, transition duration, and optional pan/zoom.
- Minimum transitions: cut, fade, crossfade.
- Support still images, animated GIFs, and video clips in the sequence.
- Optional repeat/loop and fit modes: cover, contain, fill.
- Keep slideshow timing deterministic during preview and frame-by-frame export.

3. **Multiple simultaneous layers**
- Stack multiple image/GIF/video layers over a base background.
- Per-layer visibility, opacity, position, scale, rotation, crop/fit, start/end time, and z-order.
- Provide reorder controls and a simple timeline/layer list.
- Use blend modes only where supported consistently by preview and export.
- Keep audio-reactive effects and lyric renderer as separate compositing layers.

4. **Video background**
- Import local MP4/WebM clips as background layers or slideshow items.
- Per-clip trim in/out, mute source audio by default, loop, playback speed where safe, and fit mode.
- Imported song audio remains the master soundtrack unless the user explicitly opts into source-video audio mixing.
- Synchronize video frame time with studio playback and export clocks.
- Handle decode failures and unsupported codecs with a clear fallback message.

## Editor and project model

- Add a dedicated Background Library / Timeline panel without removing existing Folia templates or current background choices.
- Use a project-level media asset registry with stable IDs; avoid storing large base64 strings in React state.
- Use IndexedDB/Blob-backed persistence for media, with project package import/export preserving referenced assets.
- Undo/redo must cover sequence and layer edits.
- Reopening a project must restore the media library, sequence, layer order, trims, transitions, and settings.
- Provide clear storage usage and missing-media recovery states.

## Preview and export requirements

- Preview and export must use the same composition rules and timing model.
- Preserve original lyric animation templates, typography, audio response, aspect ratios (9:16, 16:9, 1:1), and audio synchronization.
- Frame-by-frame export must seek video layers to deterministic timestamps where browser APIs permit.
- Real-time recording must capture the complete composition and master audio without editor controls.
- Detect WebCodecs, MediaRecorder, OffscreenCanvas, Worker, and video seeking support at runtime. Never promise a format or capture path without capability detection.
- Add a lower-memory preview mode for older Android phones: cap preview resolution/frame rate, pause hidden layers, release decoded frames, and avoid decoding unused clips.
- Export quality controls must not silently lower output resolution or frame rate. If device limits prevent export, explain and offer a supported alternative.

## Android / PWA requirements

- Keep all current Vite multi-page entries working, including Folia, timestamp, and promotion preview pages.
- Add PWA manifest, installability, and a conservative service worker strategy only after checking media caching and offline storage behavior.
- Do not precache large media or project files. Cache application shell and versioned static assets only.
- Package the built web app using Capacitor. Keep Android permissions minimal and request media access only through the platform file picker where possible.
- Test local file import, large-file handling, background/foreground behavior, audio playback, video decoding, project persistence, and export on Android 11.
- Treat tab capture, WebCodecs, OffscreenCanvas, and MediaRecorder as device/WebView-dependent. Implement capability-based fallback rather than assuming desktop Chrome behavior carries over to Android WebView.

## Acceptance checklist

- Import at least 20 images and several video clips into one project without re-importing.
- Create and save a slideshow with per-slide duration and transitions.
- Composite at least 3 simultaneous visual layers and reorder them.
- Place a video behind lyrics and export with the correct soundtrack.
- Save, close, reopen, and restore all background assets and edits.
- Verify preview/export timing parity on representative templates.
- Run existing unit tests and production build; retain source-compliance checks.
- Validate performance and export paths on the target Android device before release.

## Implementation order

1. Inspect existing customBackground asset flow, project model, IndexedDB persistence, Folia adapter, preview renderer, and export capture paths.
2. Introduce stable background-media asset IDs and a backward-compatible project schema migration.
3. Build the Background Library and slideshow sequence editor.
4. Add the layer compositor and shared preview/export timing.
5. Add video-layer seeking/decoding with device capability detection and memory safeguards.
6. Add PWA shell/manifest/service worker without caching user media.
7. Add Capacitor Android configuration and cloud APK build workflow.
8. Test on Android 11 / Samsung Galaxy A70S and document limitations.

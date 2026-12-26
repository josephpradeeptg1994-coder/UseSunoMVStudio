# PWA safe update activation

This stage replaces the previous static service worker with a build-generated, versioned worker.

## Build behavior

- Vite emits `dist/sw.js` with a unique build identifier in its cache name. The worker source therefore changes on each production build and the browser can detect a new release.
- The build worker precaches the production HTML, JavaScript, CSS, web manifest, icons, and web fonts emitted by Vite.
- The install event fills a new versioned cache but does not call `skipWaiting()`.
- The currently active worker and cache remain in place while the new worker waits.
- Activation removes only older caches with the `usesuno-studio-` prefix, then claims clients.
- Navigation is network-first with an offline app-shell fallback. Precached same-origin assets are cache-first.
- Only same-origin GET requests are handled. API calls, POST requests, and third-party requests are not intercepted.

## User-approved activation

The app observes the service worker registration. When a new worker reaches the waiting state, a banner offers **Update now**. Only that explicit action sends `SKIP_WAITING` to the waiting worker. Once the browser reports `controllerchange`, the page reloads into the new version.

The app asks the browser to check for updates at startup and when the page returns to the foreground, then at a low-frequency hourly interval while open. It does not poll continuously.

## Data safety

The update cache is separate from project persistence and the IndexedDB resource-pack database. Activation does not clear local storage, IndexedDB project data, audio, lyrics, or user-created assets. The prior app cache is retained until the new worker has installed successfully and activation begins.

## Android and browser behavior

This flow updates the installed PWA/web app served from the same HTTPS origin. It does not silently replace an Android APK installed through the package manager. Android APK updates continue to use the separately verified APK download and Android's installation confirmation.

## Verification

CI checks that the production build emits a non-empty `dist/sw.js` containing both the user-approval message handler and precache list, in addition to the normal unit tests, Chromium tests, TypeScript check, and production build.

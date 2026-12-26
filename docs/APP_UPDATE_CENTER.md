# Stage D: Update Center

The Studio Settings panel now links to an Update Center. The center supports Stable and Preview channels, persists the selected channel locally, checks for updates on app startup and when the app returns to the foreground, and allows a user-triggered check.

## Feed configuration

The updater is intentionally dormant until a private feed is configured. Set these build-time environment variables:

- `VITE_UPDATE_MANIFEST_STABLE`: HTTPS URL for the signed stable manifest.
- `VITE_UPDATE_MANIFEST_PREVIEW`: HTTPS URL for the signed preview manifest.
- `VITE_UPDATE_PUBLIC_KEY`: base64 Ed25519 public verification key.

See `.env.update.example`. Only the public key belongs in the app. Keep the private signing key outside the repository and frontend build.

## User experience

- Stable is the default channel. Preview is opt-in.
- The selected channel is stored on the device.
- Configured installations check at startup and when returning to the foreground.
- The user can open Settings → Application updates → Check now.
- Signed Android APK and web bundle downloads are SHA-256 checked before saving.
- Android APK installation still requires the Android package installer and user confirmation.
- Web bundle download is not activated in this stage. PWA/service-worker activation is explicitly deferred to the next stage.
- Resource packs are downloaded, integrity checked, staged and activated by the Stage C manager.

## Safe defaults

Without feed URL and public key, the UI explains that the private feed is not configured and performs no network request. The example manifest is not used as a live endpoint. No credentials or private signing material are embedded. Project/audio storage remains separate from resource-pack storage.

## Validation

CI covers unit tests, Chromium browser tests, TypeScript checking and production build. The update manager tests exercise disabled configuration, credential-free fetches, version comparison, hash rejection and minimum app-version enforcement.

# Stage C: Private Update Manager

This stage adds the update-management core for the private testing track. It does not publish the app or enable a public update feed.

## Implemented

- Fetches a channel-specific JSON manifest without cookies or credentials.
- Reuses Stage B schema validation and Ed25519 signature verification.
- Compares the installed app version with the release version.
- Detects resource-pack versions independently from application versions.
- Downloads resource packs over HTTPS, enforces a configurable size limit, and verifies SHA-256 before staging.
- Stores resource-pack blobs in a separate IndexedDB database, isolated from the user's project/audio database.
- Activates a staged pack by atomically switching the active-version pointer; retains the previous version and supports rollback.
- Treats resource packs as inert data. The manager does not evaluate or execute downloaded content.
- Does not silently install APKs or replace application code. Android package installation remains a user-confirmed Android action.

## Private testing defaults and limitations

- The manager is not wired into application startup yet. UI and startup integration belong to Stage D.
- No live manifest URL or public verification key is configured. Update checks remain dormant until the owner creates a free local Ed25519 key pair and deliberately configures a private testing feed.
- Example manifest URLs and signatures are placeholders, not a live release.
- No Play Store, public release, paid certificate, paid signing service, or hosted commercial update service is required.
- The app update check reports availability; it does not apply a web bundle or APK by itself.
- The user's existing projects, audio, lyrics, fonts, and media are stored separately and are not cleared by resource-pack activation or rollback.

## Main API

- `createUpdateManager(options)`
- `checkForUpdates()`
- `downloadAndActivateResourcePack(manifest)`
- `createIndexedDbResourcePackStore()`
- `compareVersions(left, right)`

## Verification

Run `npm test`, `npm run test:e2e`, and `npm run build` before proceeding to Stage D.

# App Update System Architecture

**Status:** Stage A design baseline  
**Project baseline:** fix/pcm-preview-playback at 1477c5c88e630c79664a2e5fd5cb7f602d4a0938  
**Audience:** Owner + invited users + public distribution  
**Update preference:** Automatic checks; user-approved installation/activation

## 1. Goals

Build one update system for UseSuno MV Studio that serves the owner, family/friends, and later public users without separate application code.

The system distinguishes two independently versioned update types:

1. **Application update** — changes to the application bundle or native Android APK.
2. **Resource Pack update** — fonts, templates, presets, effects, backgrounds, thumbnails, and other approved non-executable assets.

The updater must preserve user projects and imported media. It must never silently replace an Android APK or activate an unverified package.

## 2. Existing project facts

The inspected baseline already contains:

- Capacitor app identity: com.usesuno.mvstudio; app name UseSuno MV Studio; web assets in dist.
- An Android GitHub Actions workflow that currently builds a **debug APK** and uploads it as a workflow artifact. It is wired to pwa-capacitor-dev, not the selected stable baseline branch.
- A web app manifest at public/manifest.webmanifest.
- A basic service worker at public/sw.js with a fixed cache name and app-shell/assets caching.
- Package version 0.3.1.

No dedicated application/resource update manager was found in the inspected project configuration and files. The current Android workflow is not yet a production release/signing pipeline.

## 3. High-level architecture

Release publisher (owner)
→ CI build, tests and signing
→ Release repository / hosting
→ Signed update manifest
→ Web/PWA client (service-worker update) and Capacitor Android app (native update bridge)
→ Update Coordinator
→ App Update Manager and Resource Pack Manager
→ Verification, staging, user-approved install/activation, status UI

## 4. Update channels and audience

Use one product with release channels:

- **stable** — default channel for the owner, invited users, and public users.
- **preview** — optional owner-only testing channel for validating a release before stable publication.

Users see a simple version number, release notes, and update action, not Git branches.

Public distribution can use public release metadata and assets. If private/invite-only distribution is later required, access control belongs at the release-hosting layer; never embed a private token in the app.

## 5. Manifest contract

Publish one versioned JSON manifest per channel, for example:

- /updates/stable/manifest-v1.json
- /updates/preview/manifest-v1.json

The manifest is metadata only. Illustrative contract:

    {
      "schemaVersion": 1,
      "productId": "usesuno-mv-studio",
      "channel": "stable",
      "publishedAt": "2026-12-26T00:00:00Z",
      "application": {
        "version": "0.3.2",
        "minimumSupportedVersion": "0.3.0",
        "releaseNotes": ["Performance and stability improvements"],
        "web": {
          "url": "https://RELEASE-HOST/web-build.zip",
          "sha256": "64-character-lowercase-hex-digest"
        },
        "android": {
          "versionCode": 302,
          "url": "https://RELEASE-HOST/app-release.apk",
          "sha256": "64-character-lowercase-hex-digest",
          "packageId": "com.usesuno.mvstudio"
        }
      },
      "resourcePack": {
        "version": "1.0.0",
        "minimumApplicationVersion": "0.3.0",
        "url": "https://RELEASE-HOST/resource-pack.zip",
        "sha256": "64-character-lowercase-hex-digest"
      },
      "signature": {
        "algorithm": "Ed25519",
        "value": "base64-detached-signature"
      }
    }

This is an illustrative schema, not a live manifest. Production URLs, version codes, hashes, and signatures must come from actual release artifacts.

### Required validation

- HTTPS only; reject unexpected hosts and redirects outside the approved release host.
- Validate schema version, product ID, channel, semantic version, package ID, and minimum supported version.
- Verify the detached manifest signature using a public key embedded in the app.
- Verify each downloaded artifact's SHA-256 before use.
- Reject downgrade attempts unless an explicitly authorized recovery path is used.
- A checksum alone is not publisher authentication. The signed manifest binds release metadata and artifact hashes to the trusted publisher key.

## 6. Update lifecycle

### Application update

1. Check the manifest at app launch and when the app returns to foreground; throttle checks and use a short network timeout.
2. Compare installed version and channel with the signed manifest.
3. Show **Update available**, version, size (when known), release notes, and **Update now / Later**.
4. Download to a temporary staging location only after user approval.
5. Verify manifest signature, artifact SHA-256, package identity, and compatibility.
6. For web/PWA, hand off to the service-worker/browser update lifecycle and activate only after the new bundle is ready.
7. For Android APK, open Android's package installation flow. Android must show its installation confirmation; an ordinary APK download cannot silently replace the installed app.
8. Re-open the app and confirm the installed version. Preserve user data.
9. If installation fails, retain the current installed app and show a recoverable error.

### Resource Pack update

1. Check resource-pack version independently from app version.
2. Download the pack to a staging directory.
3. Validate archive paths (prevent path traversal), file allowlist, size limits, compatibility, signature, and SHA-256.
4. Do not execute JavaScript or other code from resource packs. Packs contain data/assets only.
5. Activate by switching a small active-version pointer after validation; retain the previous pack.
6. If loading or validation fails, switch back to the previous pack.

## 7. Data safety and rollback

- User audio, lyrics, projects, and exports are not update payloads.
- Updates must not clear IndexedDB, local storage, or user-selected files.
- Resource packs use versioned directories and atomic activation.
- Keep the previous known-good resource pack until the new pack passes a load check.
- Android app rollback is constrained by package/version rules; provide a recovery APK/release path rather than promising silent downgrade.
- Any future database/project migrations must be backward-compatible or include an explicit backup and recovery plan.

## 8. Responsibilities by layer

| Layer | Responsibility |
| --- | --- |
| Release publisher | Build, test, version, sign, publish artifacts and manifest |
| Manifest verifier | Authenticate publisher and validate schema/channel |
| Update coordinator | Schedule checks, compare versions, expose status |
| App update manager | Coordinate web bundle or Android installer handoff |
| Resource pack manager | Stage, verify, activate, and roll back data-only packs |
| Update UI | Explain what is available and request user approval |
| Existing service worker | Manage web/PWA bundle caching and activation; avoid a competing cache updater |

## 9. Security and operational rules

- Signing private keys stay in protected release automation secrets; never commit them.
- The app contains only the public verification key.
- Do not download and execute arbitrary code from a manifest or resource pack.
- Do not expose release-host credentials in frontend code.
- Rate-limit update checks; cache manifests briefly but revalidate before installation.
- If offline, keep the current app usable and retry later.
- If the manifest is invalid or its signature cannot be verified, do not offer the package for installation.
- Log update state and failure reason without collecting audio, lyrics, or project contents.

## 10. Implementation sequence

- **Stage A — Architecture:** this document; confirm boundaries, trust model, release channels, and update lifecycle.
- **Stage B — Manifest:** implement schema/types, example manifest, parser, signature verification, and validation tests.
- **Stage C — Manager:** implement update checking, staging, hashes, compatibility checks, resource-pack activation, and platform handoff interfaces.
- **Stage D — UI and tests:** add update status/settings UI and end-to-end coverage.
- **Separate later stage — PWA:** refine service-worker strategy and PWA installation/update experience after the updater architecture is complete.

## 11. Decisions required before release implementation

- The inspected Android workflow creates a debug APK, not a signed production APK. Establish production signing and key management before public APK updates.
- The Android workflow currently runs only on pwa-capacitor-dev; release workflow wiring must be deliberately changed in a later implementation stage.
- The website and Android wrapper may share web assets, but native APK updates still require Android installer approval.
- Exact release hosting URL and stable/preview publication policy can be finalized in Stage B. This architecture does not permanently bind the app to a domain or GitHub Releases.

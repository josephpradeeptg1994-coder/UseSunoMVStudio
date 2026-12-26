import { describe, expect, it } from 'vitest';
import {
  ManifestValidationError,
  getManifestSigningPayload,
  parseAndVerifyUpdateManifest,
  validateUpdateManifest,
} from '../src/updates/manifest';

const validManifest = () => ({
  schemaVersion: 1,
  productId: 'usesuno-mv-studio',
  channel: 'stable',
  publishedAt: '2026-12-26T10:00:00.000Z',
  application: {
    version: '0.3.2',
    minimumSupportedVersion: '0.3.0',
    releaseNotes: ['Performance improvements'],
    web: {
      url: 'https://updates.example.com/web-build.zip',
      sha256: 'a'.repeat(64),
    },
    android: {
      versionCode: 302,
      packageId: 'com.usesuno.mvstudio',
      url: 'https://updates.example.com/app-release.apk',
      sha256: 'b'.repeat(64),
    },
  },
  resourcePack: {
    version: '1.0.1',
    minimumApplicationVersion: '0.3.0',
    url: 'https://updates.example.com/resources.zip',
    sha256: 'c'.repeat(64),
  },
  signature: { algorithm: 'Ed25519', value: 'c2lnbmF0dXJl' },
});

describe('update manifest validation', () => {
  it('accepts a structurally valid stable manifest', () => {
    const manifest = validateUpdateManifest(validManifest(), { now: Date.parse('2026-12-27T00:00:00Z') });
    expect(manifest.productId).toBe('usesuno-mv-studio');
    expect(manifest.application.android?.versionCode).toBe(302);
    expect(manifest.resourcePack?.version).toBe('1.0.1');
  });

  it('accepts preview channel manifests', () => {
    expect(validateUpdateManifest({ ...validManifest(), channel: 'preview' }).channel).toBe('preview');
  });

  it('rejects an unknown schema version', () => {
    expect(() => validateUpdateManifest({ ...validManifest(), schemaVersion: 2 }))
      .toThrow(ManifestValidationError);
  });

  it('rejects a different product identity', () => {
    expect(() => validateUpdateManifest({ ...validManifest(), productId: 'another-app' }))
      .toThrow(/productId/);
  });

  it('rejects malformed semantic versions', () => {
    const input = validManifest();
    input.application.version = 'latest';
    expect(() => validateUpdateManifest(input)).toThrow(/semantic version/);
  });

  it('rejects non-HTTPS artifact URLs', () => {
    const input = validManifest();
    input.application.web.url = 'http://updates.example.com/build.zip';
    expect(() => validateUpdateManifest(input)).toThrow(/HTTPS/);
  });

  it('can restrict artifact hosts', () => {
    expect(() => validateUpdateManifest(validManifest(), { allowedHosts: ['releases.example.com'] }))
      .toThrow(/host is not approved/);
  });

  it('rejects malformed SHA-256 digests', () => {
    const input = validManifest();
    input.application.web.sha256 = '1234';
    expect(() => validateUpdateManifest(input)).toThrow(/64 hexadecimal/);
  });

  it('rejects a mismatched Android package id', () => {
    const input = validManifest();
    input.application.android.packageId = 'com.example.other';
    expect(() => validateUpdateManifest(input)).toThrow(/packageId/);
  });

  it('rejects an invalid Android version code', () => {
    const input = validManifest();
    input.application.android.versionCode = 0;
    expect(() => validateUpdateManifest(input)).toThrow(/positive integer/);
  });

  it('rejects a future publication date', () => {
    expect(() => validateUpdateManifest(validManifest(), { now: Date.parse('2026-12-25T00:00:00Z') }))
      .toThrow(/future/);
  });

  it('rejects an unsupported signature algorithm', () => {
    const input = validManifest();
    input.signature.algorithm = 'RSA';
    expect(() => validateUpdateManifest(input)).toThrow(/Ed25519/);
  });

  it('creates deterministic signing payload independent of object key order', () => {
    const manifest = validateUpdateManifest(validManifest());
    const reordered = validateUpdateManifest({
      signature: manifest.signature,
      resourcePack: validManifest().resourcePack,
      application: validManifest().application,
      publishedAt: manifest.publishedAt,
      channel: manifest.channel,
      productId: manifest.productId,
      schemaVersion: manifest.schemaVersion,
    });
    expect(Array.from(getManifestSigningPayload(manifest)))
      .toEqual(Array.from(getManifestSigningPayload(reordered)));
  });

  it('rejects invalid JSON and an unverifiable signature', async () => {
    await expect(parseAndVerifyUpdateManifest('{broken', 'AA=='))
      .rejects.toThrow(/valid JSON/);
    await expect(parseAndVerifyUpdateManifest(JSON.stringify(validManifest()), 'AA=='))
      .rejects.toThrow(/signature verification failed/);
  });
});

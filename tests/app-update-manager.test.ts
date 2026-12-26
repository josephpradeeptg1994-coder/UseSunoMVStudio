import { describe, expect, it, vi } from 'vitest';
import { createUpdateManager, compareVersions, UpdateManagerError, type ResourcePackStore } from '../src/updates/manager';

const manifest = {
  schemaVersion: 1,
  productId: 'usesuno-mv-studio',
  channel: 'stable',
  publishedAt: '2026-12-26T10:00:00.000Z',
  application: {
    version: '0.3.2',
    minimumSupportedVersion: '0.3.0',
    releaseNotes: ['Private testing update'],
    web: { url: 'https://updates.example.com/web.zip', sha256: 'a'.repeat(64) },
  },
  signature: { algorithm: 'Ed25519', value: 'AA==' },
};

describe('update manager', () => {
  it('compares semantic version core numbers', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBe(1);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.3.1', '0.3.2')).toBe(-1);
  });

  it('does not fetch when no update endpoint is configured', async () => {
    const fetcher = vi.fn();
    const manager = createUpdateManager({ manifestUrl: '', publicKeyBase64: '', channel: 'stable', currentVersion: '0.3.1', fetcher });
    await expect(manager.checkForUpdates()).rejects.toBeInstanceOf(UpdateManagerError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('requests a manifest without credentials and rejects an HTTP failure', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('offline', { status: 503 }));
    const manager = createUpdateManager({
      manifestUrl: 'https://updates.example.com/stable/manifest.json',
      publicKeyBase64: 'AA==',
      channel: 'stable',
      currentVersion: '0.3.1',
      fetcher,
    });
    await expect(manager.checkForUpdates()).rejects.toThrow(/503/);
    expect(fetcher).toHaveBeenCalledWith('https://updates.example.com/stable/manifest.json', expect.objectContaining({
      credentials: 'omit',
      cache: 'no-store',
    }));
  });

  it('does not activate a resource pack when its digest is wrong', async () => {
    const store: ResourcePackStore = {
      stage: vi.fn(), activate: vi.fn(), rollback: vi.fn().mockResolvedValue(false), getActiveVersion: vi.fn().mockResolvedValue(null),
    };
    const manager = createUpdateManager({
      manifestUrl: 'https://updates.example.com/manifest.json',
      publicKeyBase64: 'AA==',
      channel: 'stable',
      currentVersion: '0.3.1',
      resourcePackStore: store,
      fetcher: vi.fn().mockResolvedValue(new Response(new Blob(['not the expected bytes']))),
    });
    await expect(manager.downloadAndActivateResourcePack({
      ...manifest,
      resourcePack: { version: '1.0.1', minimumApplicationVersion: '0.3.0', url: 'https://updates.example.com/pack.zip', sha256: '0'.repeat(64) },
    } as never)).rejects.toThrow(/SHA-256/);
    expect(store.stage).not.toHaveBeenCalled();
    expect(store.activate).not.toHaveBeenCalled();
  });

  it('refuses a resource pack requiring a newer app', async () => {
    const store: ResourcePackStore = {
      stage: vi.fn(), activate: vi.fn(), rollback: vi.fn().mockResolvedValue(false), getActiveVersion: vi.fn().mockResolvedValue(null),
    };
    const manager = createUpdateManager({ manifestUrl: 'https://updates.example.com/manifest.json', publicKeyBase64: 'AA==', channel: 'stable', currentVersion: '0.3.1', resourcePackStore: store });
    await expect(manager.downloadAndActivateResourcePack({
      ...manifest,
      resourcePack: { version: '1.0.1', minimumApplicationVersion: '0.4.0', url: 'https://updates.example.com/pack.zip', sha256: '0'.repeat(64) },
    } as never)).rejects.toThrow(/newer application/);
  });
});

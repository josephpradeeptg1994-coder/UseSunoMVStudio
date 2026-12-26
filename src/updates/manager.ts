import {
  parseAndVerifyUpdateManifest,
  type SignedUpdateManifest,
  type UpdateChannel,
} from './manifest';

export interface ResourcePackStore {
  stage(version: string, blob: Blob, sha256: string): Promise<void>;
  activate(version: string): Promise<void>;
  rollback(): Promise<boolean>;
  getActiveVersion(): Promise<string | null>;
}

export interface UpdateManagerOptions {
  manifestUrl: string;
  publicKeyBase64: string;
  channel: UpdateChannel;
  currentVersion: string;
  fetcher?: typeof fetch;
  resourcePackStore?: ResourcePackStore;
  allowedHosts?: readonly string[];
  maxResourcePackBytes?: number;
}

export interface UpdateCheckResult {
  manifest: SignedUpdateManifest;
  applicationUpdateAvailable: boolean;
  resourcePackUpdateAvailable: boolean;
  currentResourcePackVersion: string | null;
}

export class UpdateManagerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UpdateManagerError';
  }
}

function versionParts(version: string): number[] {
  const core = version.split(/[+-]/, 1)[0];
  return core.split('.').map(part => Number(part));
}

export function compareVersions(left: string, right: string): number {
  const a = versionParts(left);
  const b = versionParts(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createUpdateManager(options: UpdateManagerOptions) {
  const fetcher = options.fetcher ?? fetch;

  async function checkForUpdates(): Promise<UpdateCheckResult> {
    if (!options.manifestUrl || !options.publicKeyBase64) {
      throw new UpdateManagerError('Update checking is not configured yet.');
    }
    const response = await fetcher(options.manifestUrl, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new UpdateManagerError('Update manifest request failed (' + response.status + ').');
    const manifest = await parseAndVerifyUpdateManifest(
      await response.text(),
      options.publicKeyBase64,
      { allowedHosts: options.allowedHosts },
    );
    if (manifest.channel !== options.channel) {
      throw new UpdateManagerError('Update manifest channel does not match this installation.');
    }
    const activePack = await options.resourcePackStore?.getActiveVersion() ?? null;
    return {
      manifest,
      applicationUpdateAvailable: compareVersions(manifest.application.version, options.currentVersion) > 0,
      resourcePackUpdateAvailable: !!manifest.resourcePack && compareVersions(manifest.resourcePack.version, activePack ?? '0.0.0') > 0,
      currentResourcePackVersion: activePack,
    };
  }

  async function downloadAndActivateResourcePack(manifest: SignedUpdateManifest): Promise<string> {
    const release = manifest.resourcePack;
    const store = options.resourcePackStore;
    if (!release || !store) throw new UpdateManagerError('Resource pack updates are not available on this platform.');
    if (compareVersions(options.currentVersion, release.minimumApplicationVersion) < 0) {
      throw new UpdateManagerError('This resource pack requires a newer application version.');
    }
    const fetchUrl = new URL(release.url);
    if (fetchUrl.protocol !== 'https:') throw new UpdateManagerError('Resource pack URL must use HTTPS.');
    const response = await fetcher(fetchUrl.toString(), { credentials: 'omit', cache: 'no-store' });
    if (!response.ok) throw new UpdateManagerError('Resource pack download failed (' + response.status + ').');
    const blob = await response.blob();
    if (blob.size > (options.maxResourcePackBytes ?? 100 * 1024 * 1024)) {
      throw new UpdateManagerError('Resource pack exceeds the allowed download size.');
    }
    const actualHash = await sha256Hex(blob);
    if (actualHash !== release.sha256.toLowerCase()) {
      throw new UpdateManagerError('Resource pack SHA-256 verification failed.');
    }
    await store.stage(release.version, blob, actualHash);
    await store.activate(release.version);
    return release.version;
  }

  return { checkForUpdates, downloadAndActivateResourcePack };
}

interface StoredPack {
  version: string;
  blob: Blob;
  sha256: string;
}

interface PackMetadata {
  activeVersion: string | null;
  previousVersion: string | null;
}

function openPackDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('usesuno-update-packs', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('packs')) db.createObjectStore('packs', { keyPath: 'version' });
      if (!db.objectStoreNames.contains('metadata')) db.createObjectStore('metadata');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open update storage.'));
  });
}

/** Stores inert resource data only. The active pointer changes atomically after staging succeeds. */
export function createIndexedDbResourcePackStore(): ResourcePackStore {
  return {
    async stage(version, blob, sha256) {
      const db = await openPackDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('packs', 'readwrite');
          tx.objectStore('packs').put({ version, blob, sha256 } satisfies StoredPack);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
      } finally { db.close(); }
    },
    async activate(version) {
      const db = await openPackDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(['packs', 'metadata'], 'readwrite');
          const packs = tx.objectStore('packs');
          const metadata = tx.objectStore('metadata');
          const get = packs.get(version);
          get.onsuccess = () => {
            if (!get.result) { tx.abort(); return; }
            const current = metadata.get('activeVersion');
            current.onsuccess = () => {
              const previous = current.result as string | null | undefined;
              metadata.put(previous ?? null, 'previousVersion');
              metadata.put(version, 'activeVersion');
            };
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('Resource pack activation aborted.'));
        });
      } finally { db.close(); }
    },
    async rollback() {
      const db = await openPackDatabase();
      try {
        return await new Promise<boolean>((resolve, reject) => {
          const tx = db.transaction(['packs', 'metadata'], 'readwrite');
          const metadata = tx.objectStore('metadata');
          const previousRequest = metadata.get('previousVersion');
          previousRequest.onsuccess = () => {
            const previous = previousRequest.result as string | null | undefined;
            if (!previous) { resolve(false); return; }
            const packRequest = tx.objectStore('packs').get(previous);
            packRequest.onsuccess = () => {
              if (!packRequest.result) { resolve(false); return; }
              const activeRequest = metadata.get('activeVersion');
              activeRequest.onsuccess = () => {
                metadata.put(previous, 'activeVersion');
                metadata.put(activeRequest.result ?? null, 'previousVersion');
              };
            };
          };
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('Resource pack rollback aborted.'));
        });
      } finally { db.close(); }
    },
    async getActiveVersion() {
      const db = await openPackDatabase();
      try {
        return await new Promise<string | null>((resolve, reject) => {
          const request = db.transaction('metadata').objectStore('metadata').get('activeVersion');
          request.onsuccess = () => resolve((request.result as string | null | undefined) ?? null);
          request.onerror = () => reject(request.error);
        });
      } finally { db.close(); }
    },
  };
}

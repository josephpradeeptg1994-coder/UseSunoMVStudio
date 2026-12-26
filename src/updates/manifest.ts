export type UpdateChannel = 'stable' | 'preview';

export interface UpdateArtifact {
  url: string;
  sha256: string;
}

export interface WebApplicationArtifact extends UpdateArtifact {}

export interface AndroidApplicationArtifact extends UpdateArtifact {
  versionCode: number;
  packageId: string;
}

export interface ApplicationRelease {
  version: string;
  minimumSupportedVersion: string;
  releaseNotes: string[];
  web?: WebApplicationArtifact;
  android?: AndroidApplicationArtifact;
}

export interface ResourcePackRelease extends UpdateArtifact {
  version: string;
  minimumApplicationVersion: string;
}

export interface SignedUpdateManifest {
  schemaVersion: 1;
  productId: 'usesuno-mv-studio';
  channel: UpdateChannel;
  publishedAt: string;
  application: ApplicationRelease;
  resourcePack?: ResourcePackRelease;
  signature: {
    algorithm: 'Ed25519';
    value: string;
  };
}

export interface ManifestValidationOptions {
  allowedHosts?: readonly string[];
  now?: number;
}

export class ManifestValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ManifestValidationError';
  }
}

const VERSION_PATTERN = /^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ManifestValidationError(label + ' must be a non-empty string.');
  }
  return value;
}

function validateVersion(value: unknown, label: string): string {
  const version = requireString(value, label);
  if (!VERSION_PATTERN.test(version)) {
    throw new ManifestValidationError(label + ' must be a semantic version (x.y.z).');
  }
  return version;
}

function validateArtifact(value: unknown, label: string, options: ManifestValidationOptions): UpdateArtifact {
  if (!isRecord(value)) throw new ManifestValidationError(label + ' must be an object.');
  const urlText = requireString(value.url, label + '.url');
  let url: URL;
  try {
    url = new URL(urlText);
  } catch {
    throw new ManifestValidationError(label + '.url must be an absolute HTTPS URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new ManifestValidationError(label + '.url must use HTTPS and contain no credentials.');
  }
  if (options.allowedHosts?.length && !options.allowedHosts.includes(url.hostname)) {
    throw new ManifestValidationError(label + '.url host is not approved.');
  }
  const sha256 = requireString(value.sha256, label + '.sha256');
  if (!SHA256_PATTERN.test(sha256)) {
    throw new ManifestValidationError(label + '.sha256 must contain exactly 64 hexadecimal characters.');
  }
  return { url: url.toString(), sha256: sha256.toLowerCase() };
}

export function validateUpdateManifest(
  input: unknown,
  options: ManifestValidationOptions = {},
): SignedUpdateManifest {
  if (!isRecord(input)) throw new ManifestValidationError('Manifest must be a JSON object.');
  if (input.schemaVersion !== 1) throw new ManifestValidationError('Unsupported manifest schemaVersion.');
  if (input.productId !== 'usesuno-mv-studio') throw new ManifestValidationError('Manifest productId does not match this app.');
  if (input.channel !== 'stable' && input.channel !== 'preview') {
    throw new ManifestValidationError('Manifest channel must be stable or preview.');
  }

  const publishedAt = requireString(input.publishedAt, 'publishedAt');
  const publishedTime = Date.parse(publishedAt);
  if (!Number.isFinite(publishedTime)) throw new ManifestValidationError('publishedAt must be a valid ISO date.');
  if (publishedTime > (options.now ?? Date.now()) + 5 * 60 * 1000) {
    throw new ManifestValidationError('Manifest publication time is in the future.');
  }

  if (!isRecord(input.application)) throw new ManifestValidationError('application must be an object.');
  const app = input.application;
  const application: ApplicationRelease = {
    version: validateVersion(app.version, 'application.version'),
    minimumSupportedVersion: validateVersion(app.minimumSupportedVersion, 'application.minimumSupportedVersion'),
    releaseNotes: Array.isArray(app.releaseNotes)
      ? app.releaseNotes.map((note, index) => requireString(note, 'application.releaseNotes[' + index + ']'))
      : (() => { throw new ManifestValidationError('application.releaseNotes must be an array.'); })(),
  };

  if (app.web !== undefined) application.web = validateArtifact(app.web, 'application.web', options);
  if (app.android !== undefined) {
    if (!isRecord(app.android)) throw new ManifestValidationError('application.android must be an object.');
    const artifact = validateArtifact(app.android, 'application.android', options);
    if (!Number.isSafeInteger(app.android.versionCode) || (app.android.versionCode as number) < 1) {
      throw new ManifestValidationError('application.android.versionCode must be a positive integer.');
    }
    const packageId = requireString(app.android.packageId, 'application.android.packageId');
    if (packageId !== 'com.usesuno.mvstudio') {
      throw new ManifestValidationError('application.android.packageId does not match this app.');
    }
    application.android = { ...artifact, versionCode: app.android.versionCode as number, packageId };
  }
  if (!application.web && !application.android) {
    throw new ManifestValidationError('application must include a web or android artifact.');
  }

  let resourcePack: ResourcePackRelease | undefined;
  if (input.resourcePack !== undefined) {
    if (!isRecord(input.resourcePack)) throw new ManifestValidationError('resourcePack must be an object.');
    const artifact = validateArtifact(input.resourcePack, 'resourcePack', options);
    resourcePack = {
      ...artifact,
      version: validateVersion(input.resourcePack.version, 'resourcePack.version'),
      minimumApplicationVersion: validateVersion(input.resourcePack.minimumApplicationVersion, 'resourcePack.minimumApplicationVersion'),
    };
  }

  if (!isRecord(input.signature) || input.signature.algorithm !== 'Ed25519') {
    throw new ManifestValidationError('signature must use Ed25519.');
  }
  const signature = requireString(input.signature.value, 'signature.value');
  if (!BASE64_PATTERN.test(signature) || signature.length === 0) {
    throw new ManifestValidationError('signature.value must be valid base64.');
  }

  return {
    schemaVersion: 1,
    productId: 'usesuno-mv-studio',
    channel: input.channel,
    publishedAt,
    application,
    ...(resourcePack ? { resourcePack } : {}),
    signature: { algorithm: 'Ed25519', value: signature },
  };
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (isRecord(value)) {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalize(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

/** Returns the exact UTF-8 payload the release publisher must sign (signature field omitted). */
export function getManifestSigningPayload(manifest: SignedUpdateManifest): Uint8Array {
  const unsigned = { ...manifest };
  delete (unsigned as Partial<SignedUpdateManifest>).signature;
  return new TextEncoder().encode(canonicalize(unsigned));
}

/** Fail-closed Ed25519 verification. The app embeds only the public key, never the signing key. */
export async function verifyManifestSignature(
  manifest: SignedUpdateManifest,
  publicKeyBase64: string,
): Promise<boolean> {
  if (!globalThis.crypto?.subtle || typeof atob !== 'function') return false;
  try {
    const binary = atob(publicKeyBase64);
    const keyBytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const signatureBinary = atob(manifest.signature.value);
    const signatureBytes = Uint8Array.from(signatureBinary, character => character.charCodeAt(0));
    const publicKey = await crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'Ed25519' } as AlgorithmIdentifier,
      false,
      ['verify'],
    );
    return await crypto.subtle.verify(
      { name: 'Ed25519' } as AlgorithmIdentifier,
      publicKey,
      signatureBytes,
      getManifestSigningPayload(manifest),
    );
  } catch {
    return false;
  }
}

export async function parseAndVerifyUpdateManifest(
  json: string,
  publicKeyBase64: string,
  options: ManifestValidationOptions = {},
): Promise<SignedUpdateManifest> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ManifestValidationError('Manifest is not valid JSON.');
  }
  const manifest = validateUpdateManifest(parsed, options);
  if (!(await verifyManifestSignature(manifest, publicKeyBase64))) {
    throw new ManifestValidationError('Manifest signature verification failed.');
  }
  return manifest;
}

export type GraphicsCapability = 'webgl2' | 'webgl1' | 'canvas2d' | 'none';
export interface DeviceCapabilities {
  deviceMemoryGiB?: number;
  logicalCores?: number;
  maxTouchPoints: number;
  viewportWidth: number;
  viewportHeight: number;
  pixelRatio: number;
  graphics: GraphicsCapability;
  offscreenCanvas: boolean;
  worker: boolean;
  webCodecs: boolean;
  mediaRecorder: boolean;
  indexedDb: boolean;
  reducedMotion: boolean;
  saveData: boolean;
  isMobileLike: boolean;
  userAgent: string;
}
function testGraphics(scope: Window): GraphicsCapability {
  try {
    const canvas = scope.document.createElement('canvas');
    if (canvas.getContext('webgl2')) return 'webgl2';
    if (canvas.getContext('webgl')) return 'webgl1';
    if (canvas.getContext('2d')) return 'canvas2d';
  } catch { /* Capability probing must never block app startup. */ }
  return 'none';
}
/** Runtime capability snapshot; avoids device-model and user-agent tier lists. */
export function detectDeviceCapabilities(scope: Window = window): DeviceCapabilities {
  const nav = scope.navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const optionalWindow = scope as Window & { VideoEncoder?: unknown; VideoDecoder?: unknown; OffscreenCanvas?: unknown; Worker?: unknown; MediaRecorder?: unknown };
  const ua = nav.userAgent ?? '';
  return {
    deviceMemoryGiB: Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : undefined,
    logicalCores: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : undefined,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    viewportWidth: scope.innerWidth,
    viewportHeight: scope.innerHeight,
    pixelRatio: Math.max(1, scope.devicePixelRatio || 1),
    graphics: testGraphics(scope),
    offscreenCanvas: typeof optionalWindow.OffscreenCanvas === 'function',
    worker: typeof optionalWindow.Worker === 'function',
    webCodecs: typeof optionalWindow.VideoEncoder === 'function' && typeof optionalWindow.VideoDecoder === 'function',
    mediaRecorder: typeof optionalWindow.MediaRecorder === 'function',
    indexedDb: typeof scope.indexedDB !== 'undefined',
    reducedMotion: scope.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    saveData: nav.connection?.saveData ?? false,
    isMobileLike: (nav.maxTouchPoints ?? 0) > 0 || /Android|iPhone|iPad|Mobile/i.test(ua),
    userAgent: ua,
  };
}

import { describe, expect, it } from 'vitest';
import { AdaptivePerformanceEngine } from '../src/performance/adaptivePerformance';
import type { DeviceCapabilities } from '../src/performance/deviceIntelligence';
const caps = (overrides: Partial<DeviceCapabilities> = {}): DeviceCapabilities => ({
  maxTouchPoints: 0, viewportWidth: 1280, viewportHeight: 720, pixelRatio: 1, graphics: 'webgl2',
  offscreenCanvas: true, worker: true, webCodecs: true, mediaRecorder: true, indexedDb: true,
  reducedMotion: false, saveData: false, isMobileLike: false, userAgent: 'test',
  deviceMemoryGiB: 8, logicalCores: 8, ...overrides,
});
describe('AdaptivePerformanceEngine', () => {
  it('selects high preview quality on a capable runtime', () => {
    const engine = new AdaptivePerformanceEngine(caps());
    expect(engine.quality.tier).toBe('high');
  });
  it('starts conservatively on constrained hardware', () => {
    const engine = new AdaptivePerformanceEngine(caps({ deviceMemoryGiB: 2, logicalCores: 4, graphics: 'canvas2d', offscreenCanvas: false, worker: false }));
    expect(engine.quality.tier).toBe('conservative');
  });
  it('steps down after sustained slow frames with a cooldown', () => {
    let now = 10000;
    const engine = new AdaptivePerformanceEngine(caps(), () => now);
    for (let i = 0; i < 8; i++) engine.sampleFrame(50);
    expect(engine.quality.tier).toBe('balanced');
    now += 2600;
    for (let i = 0; i < 8; i++) engine.sampleFrame(60);
    expect(engine.quality.tier).toBe('conservative');
  });
  it('recovers after sustained performance headroom', () => {
    let now = 10000;
    const engine = new AdaptivePerformanceEngine(caps({ deviceMemoryGiB: 2, logicalCores: 4, graphics: 'canvas2d', offscreenCanvas: false, worker: false }), () => now);
    now += 2600;
    for (let i = 0; i < 45; i++) engine.sampleFrame(5);
    expect(engine.quality.tier).toBe('balanced');
  });
});

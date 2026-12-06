import type { DeviceCapabilities } from './deviceIntelligence';
export type PerformanceTier = 'conservative' | 'balanced' | 'high';
export interface AdaptiveQuality {
  tier: PerformanceTier;
  previewScale: number;
  previewFps: number;
  particleScale: number;
  blurScale: number;
  maxConcurrentVideoDecodes: number;
  pauseHiddenLayers: boolean;
}
export interface FrameSample { frameDurationMs: number; }
const profiles: Record<PerformanceTier, AdaptiveQuality> = {
  conservative: { tier: 'conservative', previewScale: 0.5, previewFps: 24, particleScale: 0.25, blurScale: 0.35, maxConcurrentVideoDecodes: 1, pauseHiddenLayers: true },
  balanced: { tier: 'balanced', previewScale: 0.72, previewFps: 30, particleScale: 0.65, blurScale: 0.7, maxConcurrentVideoDecodes: 2, pauseHiddenLayers: true },
  high: { tier: 'high', previewScale: 1, previewFps: 60, particleScale: 1, blurScale: 1, maxConcurrentVideoDecodes: 4, pauseHiddenLayers: true },
};
function initialTier(c: DeviceCapabilities): PerformanceTier {
  let score = 0;
  if ((c.deviceMemoryGiB ?? 4) >= 6) score++;
  if ((c.logicalCores ?? 4) >= 8) score++;
  if (c.graphics === 'webgl2') score++;
  if (c.offscreenCanvas && c.worker) score++;
  if (c.saveData || c.reducedMotion) score -= 2;
  if (c.graphics === 'none') score -= 2;
  return score >= 3 ? 'high' : score <= 0 ? 'conservative' : 'balanced';
}
/** Preview quality adapts independently; it never mutates export settings. */
export class AdaptivePerformanceEngine {
  private tier: PerformanceTier;
  private slowSamples = 0;
  private fastSamples = 0;
  private lastChangeAt = 0;
  constructor(readonly capabilities: DeviceCapabilities, private readonly now: () => number = () => Date.now()) {
    this.tier = initialTier(capabilities);
  }
  get quality(): AdaptiveQuality { return { ...profiles[this.tier] }; }
  sampleFrame(frameDurationMs: number): AdaptiveQuality {
    const budget = 1000 / this.quality.previewFps;
    if (!Number.isFinite(frameDurationMs) || frameDurationMs <= 0) return this.quality;
    if (frameDurationMs > budget * 1.35) { this.slowSamples++; this.fastSamples = 0; }
    else if (frameDurationMs < budget * 0.7) { this.fastSamples++; this.slowSamples = 0; }
    else { this.slowSamples = Math.max(0, this.slowSamples - 1); this.fastSamples = Math.max(0, this.fastSamples - 1); }
    if (this.now() - this.lastChangeAt < 2500) return this.quality;
    if (this.slowSamples >= 8 && this.tier !== 'conservative') this.setTier(this.tier === 'high' ? 'balanced' : 'conservative');
    else if (this.fastSamples >= 45 && this.tier !== 'high') this.setTier(this.tier === 'conservative' ? 'balanced' : 'high');
    return this.quality;
  }
  setPreviewTier(tier: PerformanceTier) { this.setTier(tier); return this.quality; }
  private setTier(tier: PerformanceTier) {
    if (tier === this.tier) return;
    this.tier = tier; this.slowSamples = 0; this.fastSamples = 0; this.lastChangeAt = this.now();
  }
}

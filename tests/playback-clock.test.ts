import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeAudio extends EventTarget {
  src = ''; preload = ''; private position = 0; duration = 60; paused = true; seeking = false;
  get currentTime() { return this.position; }
  set currentTime(value: number) { this.position = value; this.seeking = true; }
  play = vi.fn(async () => { this.paused = false; this.dispatchEvent(new Event('playing')); });
  pause = vi.fn(() => { this.paused = true; this.dispatchEvent(new Event('pause')); });
  load = vi.fn();
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  settle(time = this.currentTime) { this.position = time; this.seeking = false; this.dispatchEvent(new Event('seeked')); }
}
let audio: FakeAudio;
let clock: import('../src/audio/clock').PlaybackClock;
let visibility = 'visible';
const listeners = new Map<string, EventListener>();
const documentStub = {
  addEventListener: (name: string, listener: EventListener) => listeners.set(name, listener),
  removeEventListener: (name: string) => listeners.delete(name),
  get visibilityState() { return visibility; },
};
afterEach(() => {
  clock?.dispose(); vi.unstubAllGlobals(); listeners.clear(); visibility = 'visible';
});
async function setup() {
  vi.stubGlobal('Audio', class extends FakeAudio { constructor() { super(); audio = this; } });
  vi.stubGlobal('document', documentStub);
  const { PlaybackClock } = await import('../src/audio/clock');
  clock = new PlaybackClock(); clock.attach('blob:fixture', 60); audio.settle(0);
  return clock;
}
describe('PlaybackClock transport and seek synchronization', () => {
  it('keeps play and pause state aligned with media events', async () => {
    const c = await setup(); await c.play(); expect(c.playing).toBe(true);
    c.pause(); expect(c.playing).toBe(false); expect(audio.paused).toBe(true);
  });
  it('seeks backward and forward to the settled media position', async () => {
    const c = await setup(); c.seek(34); expect(c.time).toBe(34);
    audio.settle(34); expect(c.time).toBe(34);
    c.seek(8); audio.settle(8); expect(c.time).toBe(8);
  });
  it('ignores a stale seeked event after a newer rapid seek request', async () => {
    const c = await setup(); c.seek(12); audio.seeking = true; c.seek(47);
    audio.currentTime = 12; audio.seeking = true; audio.dispatchEvent(new Event('seeked'));
    expect(c.time).toBe(47);
    audio.settle(46.96); expect(c.time).toBe(46.96);
  });
  it('accepts the actual settled media time when a mobile seek lands near the target', async () => {
    const c = await setup(); c.seek(34);
    audio.settle(33.96);
    expect(c.time).toBe(33.96);
    expect(c.tick()).toBe(33.96);
  });
  it('resumes playback only after a scrub seek settles', async () => {
    const c = await setup(); await c.play(); c.beginScrub();
    c.previewSeek(18); c.previewSeek(29); c.finishScrub(29);
    expect(c.playing).toBe(false); audio.settle(29); await Promise.resolve();
    expect(c.time).toBe(29); expect(c.playing).toBe(true);
  });
  it('reconciles the clock when the page returns to the foreground', async () => {
    const c = await setup(); await c.play(); audio.currentTime = 41.25;
    visibility = 'visible'; listeners.get('visibilitychange')?.(new Event('visibilitychange'));
    expect(c.time).toBeCloseTo(41.25); expect(c.playing).toBe(true);
  });
});

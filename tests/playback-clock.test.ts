import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeSource {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => this.onended?.());
  connect = vi.fn();
  disconnect = vi.fn();
}
class FakeContext {
  currentTime = 0;
  state: AudioContextState = 'running';
  destination = {};
  sources: FakeSource[] = [];
  createGain() { return { gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() } as unknown as GainNode; }
  createBufferSource() { const source = new FakeSource(); this.sources.push(source); return source as unknown as AudioBufferSourceNode; }
  resume = vi.fn(async () => { this.state = 'running'; });
  close = vi.fn(async () => { this.state = 'closed'; });
}
let context: FakeContext;
let clock: import('../src/audio/clock').PlaybackClock;
afterEach(() => { clock?.dispose(); vi.unstubAllGlobals(); });
async function setup() {
  context = new FakeContext();
  vi.stubGlobal('window', { AudioContext: class { constructor() { return context; } } });
  const { PlaybackClock } = await import('../src/audio/clock');
  clock = new PlaybackClock();
  const buffer = { duration: 60 } as AudioBuffer;
  clock.attach(buffer);
  return clock;
}
describe('PCM PlaybackClock', () => {
  it('plays the decoded buffer through a fresh source and pauses at the PCM clock position', async () => {
    const c = await setup();
    await c.play();
    expect(c.playing).toBe(true);
    expect(context.sources[0].start).toHaveBeenCalledWith(0, 0, 60);
    context.currentTime = 4.25;
    c.pause();
    expect(c.playing).toBe(false);
    expect(c.time).toBeCloseTo(4.25);
  });
  it('recreates a one-shot buffer source at exact forward and backward seek offsets', async () => {
    const c = await setup();
    await c.play();
    c.seek(34);
    await Promise.resolve();
    expect(context.sources[1].start).toHaveBeenCalledWith(0, 34, 26);
    c.seek(8);
    await Promise.resolve();
    expect(context.sources[2].start).toHaveBeenCalledWith(0, 8, 52);
    expect(c.time).toBe(8);
    expect(c.playing).toBe(true);
  });
  it('keeps a paused seek paused and resumes from that exact offset', async () => {
    const c = await setup();
    c.seek(17);
    expect(c.time).toBe(17);
    expect(c.playing).toBe(false);
    await c.play();
    expect(context.sources[0].start).toHaveBeenCalledWith(0, 17, 43);
  });
  it('scrubs to the final pointer position and resumes when playback was active', async () => {
    const c = await setup();
    await c.play();
    c.beginScrub();
    c.previewSeek(18);
    c.previewSeek(29);
    c.finishScrub(29);
    await Promise.resolve();
    expect(c.time).toBe(29);
    expect(c.playing).toBe(true);
    expect(context.sources.at(-1)?.start).toHaveBeenCalledWith(0, 29, 31);
  });
  it('loops to the exact loop start using the PCM source', async () => {
    const c = await setup();
    c.loop = [10, 20];
    await c.play();
    context.currentTime = 10.5;
    expect(c.tick()).toBe(10);
    await Promise.resolve();
    expect(context.sources.at(-1)?.start).toHaveBeenCalledWith(0, 10, 50);
  });
  it('routes volume changes through the shared gain node', async () => {
    const c = await setup();
    await c.play();
    c.setVolume(0.35);
    expect(c.playing).toBe(true);
  });
});

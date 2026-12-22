// One PCM-backed clock drives preview, lyrics, timeline, loops and transport.
// Preview and export now consume the same decoded AudioBuffer, avoiding HTML media
// element keyframe/demux seek behaviour on mobile browsers.
export class PlaybackClock {
  time = 0;
  duration = 46;
  playing = false;
  exporting = false;
  loop: [number, number] | null = null;
  seekRevision = 0;
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private startedAt = 0;
  private offset = 0;
  private generation = 0;
  private volume = 1;
  private listeners = new Set<() => void>();
  private scrubbing = false;
  private scrubWasPlaying = false;
  private resumeAfterSeek = false;
  private disposed = false;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.playing;
  private emit() { this.listeners.forEach(fn => fn()); }
  private ensureContext() {
    if (!this.context) {
      const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('audio_context_unsupported');
      this.context = new Ctor();
      this.gain = this.context.createGain();
      this.gain.gain.value = this.volume;
      this.gain.connect(this.context.destination);
    }
    return this.context;
  }
  attach(buffer: AudioBuffer, duration = buffer.duration) {
    this.stopSource();
    this.buffer = buffer;
    this.duration = Math.max(0, Math.min(duration, buffer.duration));
    this.offset = this.time = 0;
    this.playing = false;
    this.scrubbing = false;
    this.resumeAfterSeek = false;
    this.emit();
  }
  detach(duration = 46) {
    this.stopSource();
    this.buffer = null;
    this.duration = duration;
    this.offset = this.time = 0;
    this.playing = false;
    this.emit();
  }
  setVolume(value: number) {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    if (this.gain && this.context) this.gain.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.01);
  }
  private currentTime() {
    if (!this.playing || !this.context) return this.offset;
    return Math.max(0, Math.min(this.duration, this.offset + this.context.currentTime - this.startedAt));
  }
  private stopSource() {
    this.generation++;
    const old = this.source;
    this.source = null;
    if (old) {
      old.onended = null;
      try { old.stop(); } catch { /* already stopped */ }
      try { old.disconnect(); } catch { /* already disconnected */ }
    }
    this.playing = false;
  }
  private startSource(at: number) {
    const context = this.ensureContext();
    if (!this.buffer) throw new Error('audio_missing');
    const target = Math.max(0, Math.min(this.duration, at));
    if (target >= this.duration) {
      this.offset = this.time = this.duration;
      this.playing = false;
      this.emit();
      return;
    }
    const source = context.createBufferSource();
    const token = ++this.generation;
    source.buffer = this.buffer;
    source.connect(this.gain!);
    source.onended = () => {
      if (token !== this.generation || this.source !== source) return;
      this.source = null;
      this.playing = false;
      this.offset = this.time = this.duration;
      try { source.disconnect(); } catch { /* already disconnected */ }
      this.emit();
    };
    this.offset = this.time = target;
    this.startedAt = context.currentTime;
    this.source = source;
    this.playing = true;
    source.start(0, target, Math.max(0.001, this.duration - target));
    this.emit();
  }
  beginScrub() {
    if (this.scrubbing) return;
    this.scrubbing = true;
    this.scrubWasPlaying = this.playing;
    if (this.playing) this.pause();
    this.emit();
  }
  previewSeek(time: number) {
    const target = Math.max(0, Math.min(this.duration, Number.isFinite(time) ? time : 0));
    this.time = target;
    this.seekRevision++;
    this.emit();
  }
  finishScrub(time = this.time) {
    if (!this.scrubbing) { this.seek(time); return; }
    const resume = this.scrubWasPlaying;
    this.scrubbing = false;
    this.scrubWasPlaying = false;
    this.seek(time);
    if (resume) { this.resumeAfterSeek = true; void this.play().catch(() => {}); }
  }
  seek(time: number) {
    const target = Math.max(0, Math.min(this.duration, Number.isFinite(time) ? time : 0));
    const resume = this.playing || this.resumeAfterSeek;
    this.resumeAfterSeek = resume;
    this.stopSource();
    this.scrubbing = false;
    this.offset = this.time = target;
    this.seekRevision++;
    this.emit();
    if (resume && this.buffer) {
      const token = this.generation;
      void this.ensureContext().resume().then(() => {
        if (token === this.generation && !this.disposed) { this.resumeAfterSeek = false; this.startSource(target); }
      }).catch(() => { this.playing = false; this.emit(); });
    } else {
      this.resumeAfterSeek = false;
    }
  }
  tick() {
    if (this.playing) {
      this.time = this.currentTime();
      if (this.loop && this.time >= this.loop[1]) this.seek(this.loop[0]);
      else if (this.time >= this.duration) {
        this.stopSource();
        this.offset = this.time = this.duration;
      }
    }
    return this.time;
  }
  async play() {
    if (!this.buffer) throw new Error('audio_missing');
    const context = this.ensureContext();
    await context.resume();
    if (this.disposed) return;
    if (this.playing) return;
    if (this.offset >= this.duration - 0.001) this.offset = this.time = 0;
    this.startSource(this.offset);
  }
  pause() {
    if (this.playing) {
      this.offset = this.currentTime();
      this.stopSource();
      this.time = this.offset;
    }
    this.resumeAfterSeek = false;
    this.emit();
  }
  dispose() {
    this.disposed = true;
    this.pause();
    this.buffer = null;
    this.gain?.disconnect();
    if (this.context && this.context.state !== 'closed') void this.context.close();
    this.context = null;
    this.gain = null;
    this.listeners.clear();
  }
}

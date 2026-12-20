// One media element is authoritative. All preview surfaces read its confirmed media time.
export class PlaybackClock {
  audio = new Audio(); time = 0; duration = 46; playing = false; exporting = false; loop: [number, number] | null = null;
  seekRevision = 0;
  private pendingSeekTime: number | null = null;
  private seekRetryCount = 0;
  private scrubbing = false;
  private scrubWasPlaying = false;
  private resumeAfterSeek = false;
  private listeners = new Set<() => void>();
  constructor() {
    this.audio.preload = 'auto';
    this.audio.addEventListener('timeupdate', this.syncFromAudio);
    this.audio.addEventListener('playing', this.handlePlaying);
    this.audio.addEventListener('pause', this.handlePause);
    this.audio.addEventListener('seeked', this.handleSeeked);
    this.audio.addEventListener('ended', this.handleEnded);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.playing;
  private emit() { this.listeners.forEach(fn => fn()); }
  private syncFromAudio = () => {
    if (!this.audio.src || this.pendingSeekTime !== null || this.scrubbing) return;
    const next = Math.max(0, Math.min(this.duration, this.audio.currentTime));
    if (Math.abs(next - this.time) > 0.001) { this.time = next; this.emit(); }
  };
  private handlePlaying = () => { this.playing = true; this.syncFromAudio(); this.emit(); };
  private handlePause = () => { this.playing = false; this.syncFromAudio(); this.emit(); };
  private handleSeeked = () => {
    // A seek is complete only when the media element says it is no longer seeking.
    // Do not compare against the requested target: mobile decoders can settle at a
    // nearby keyframe, and currentTime after seeked is the authoritative position.
    if (this.audio.seeking) return;
    if (this.pendingSeekTime !== null && Math.abs(this.audio.currentTime - this.pendingSeekTime) > 0.5 && this.seekRetryCount < 2) {
      // A late completion from an earlier request can arrive after a newer target
      // was requested. Re-issue the latest target instead of accepting stale time
      // or leaving the clock permanently pending.
      this.seekRetryCount++;
      this.audio.currentTime = this.pendingSeekTime;
      return;
    }
    this.pendingSeekTime = null;
    this.seekRetryCount = 0;
    this.time = Math.max(0, Math.min(this.duration, this.audio.currentTime));
    this.emit();
    if (this.resumeAfterSeek) {
      this.resumeAfterSeek = false;
      void this.play().catch(() => {});
    }
  };
  private handleEnded = () => { this.playing = false; this.time = this.duration; this.pendingSeekTime = null; this.resumeAfterSeek = false; this.emit(); };
  private handleVisibility = () => {
    if (document.visibilityState !== 'visible') return;
    this.playing = !this.audio.paused && !!this.audio.src;
    if (this.pendingSeekTime === null) this.syncFromAudio();
    this.emit();
  };
  attach(url: string, duration: number) { this.pause(); this.audio.src = url; this.duration = duration; this.seek(0); }
  beginScrub() {
    if (this.scrubbing) return;
    this.scrubbing = true;
    this.scrubWasPlaying = this.playing && !this.audio.paused;
    if (this.scrubWasPlaying) this.audio.pause();
    this.playing = false;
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
    this.scrubbing = false;
    this.resumeAfterSeek = this.scrubWasPlaying;
    this.scrubWasPlaying = false;
    this.seek(time);
  }
  seek(time: number) {
    this.scrubbing = false;
    const target = Math.max(0, Math.min(this.duration, Number.isFinite(time) ? time : 0));
    this.seekRevision++;
    if (!this.audio.src) {
      this.pendingSeekTime = null;
      this.time = target;
      this.emit();
      return;
    }

    // If this is already the settled position, avoid creating a seek transaction.
    if (this.pendingSeekTime === null && !this.audio.seeking && Math.abs(this.audio.currentTime - target) < 0.02) {
      this.time = Math.max(0, Math.min(this.duration, this.audio.currentTime));
      this.emit();
      if (this.resumeAfterSeek) {
        this.resumeAfterSeek = false;
        void this.play().catch(() => {});
      }
      return;
    }

    const wasPlaying = this.playing && !this.audio.paused;
    this.pendingSeekTime = target;
    this.seekRetryCount = 0;
    this.resumeAfterSeek = this.resumeAfterSeek || wasPlaying;
    // Pause around explicit seeks so Android Chrome cannot continue decoding from
    // the old playback pipeline while the new media position is being resolved.
    if (wasPlaying) this.audio.pause();
    this.time = target;
    this.audio.currentTime = target;
    // Intentionally do not clear pendingSeekTime here. currentTime can reflect the
    // requested value before the asynchronous seek has actually completed.
    this.emit();
  }
  tick() {
    if (this.audio.src && this.pendingSeekTime === null && !this.scrubbing) {
      this.time = Math.max(0, Math.min(this.duration, this.audio.currentTime));
      if (this.playing && this.loop && this.time >= this.loop[1]) this.seek(this.loop[0]);
    }
    return this.time;
  }
  async play() {
    if (!this.audio.src) throw new Error('audio_missing');
    if (this.pendingSeekTime !== null || this.audio.seeking) {
      this.resumeAfterSeek = true;
      return;
    }
    if (this.time >= this.duration - 0.02) this.seek(0);
    if (this.pendingSeekTime !== null) { this.resumeAfterSeek = true; return; }
    await this.audio.play();
    this.playing = true;
    this.emit();
  }
  pause() {
    this.resumeAfterSeek = false;
    this.audio.pause();
    this.playing = false;
    this.emit();
  }
  dispose() {
    this.pause();
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.audio.removeEventListener('timeupdate', this.syncFromAudio);
    this.audio.removeEventListener('playing', this.handlePlaying);
    this.audio.removeEventListener('pause', this.handlePause);
    this.audio.removeEventListener('seeked', this.handleSeeked);
    this.audio.removeEventListener('ended', this.handleEnded);
    this.pendingSeekTime = null;
    this.scrubbing = false;
    this.resumeAfterSeek = false;
    this.audio.removeAttribute('src');
    this.audio.load();
  }
}

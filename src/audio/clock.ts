// A single media clock supplies the canvas, transport, timeline and timing editor.
export class PlaybackClock {
  audio = new Audio(); time = 0; duration = 46; playing = false; exporting = false; loop: [number, number] | null = null;
  seekRevision = 0;
  private pendingSeekTime: number | null = null;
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
    // A seeked event is emitted only after the media element has completed its
    // active seek. On mobile browsers currentTime may settle a little away from
    // the requested value (codec/keyframe precision), so comparing it to the
    // requested target can leave pendingSeekTime set forever and freeze lyrics.
    // If another seek is still active, this event is stale and must be ignored.
    if (this.audio.seeking) return;
    this.pendingSeekTime = null;
    this.time = Math.max(0, Math.min(this.duration, this.audio.currentTime));
    this.emit();
    if (this.resumeAfterSeek) { this.resumeAfterSeek = false; void this.play().catch(() => {}); }
  };
  private handleEnded = () => { this.playing = false; this.time = this.duration; this.pendingSeekTime = null; this.emit(); };
  private handleVisibility = () => {
    if (document.visibilityState !== 'visible') return;
    // Mobile browsers throttle animation frames while another app is foregrounded.
    // Reconcile immediately from the media element before preview and lyrics resume.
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
    if (this.resumeAfterSeek && this.pendingSeekTime === null) {
      this.resumeAfterSeek = false;
      void this.play().catch(() => {});
    }
  }
  seek(time: number) {
    this.scrubbing = false;
    const target = Math.max(0, Math.min(this.duration, Number.isFinite(time) ? time : 0));
    this.time = target;
    this.seekRevision++;
    if (this.audio.src) {
      this.pendingSeekTime = target;
      this.audio.currentTime = target;
      if (!this.audio.seeking && Math.abs(this.audio.currentTime - target) < 0.08) this.pendingSeekTime = null;
    } else {
      this.pendingSeekTime = null;
    }
    this.emit();
  }
  tick() {
    if (this.audio.src && this.pendingSeekTime === null && !this.scrubbing) {
      this.time = Math.max(0, Math.min(this.duration, this.audio.currentTime));
      if (this.playing && this.loop && this.time >= this.loop[1]) this.seek(this.loop[0]);
    }
    return this.time;
  }
  async play() { if (!this.audio.src) throw new Error('audio_missing'); if (this.time >= this.duration - 0.02) this.seek(0); await this.audio.play(); this.playing = true; this.emit(); }
  pause() { this.audio.pause(); this.playing = false; this.emit(); }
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

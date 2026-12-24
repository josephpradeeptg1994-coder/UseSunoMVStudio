import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { AudioLines, Repeat2, Type, ZoomIn, ZoomOut, LocateFixed } from 'lucide-react';
import { timeLabel, type Project } from '../domain/model';
import type { PlaybackClock } from '../audio/clock';
import { useTranslation } from 'react-i18next';

export function Timeline({ project, peaks, clock, selected, select }: { project: Project; peaks: number[]; clock: PlaybackClock; selected: string | null; select: (id: string) => void }) {
  const { t } = useTranslation();
  const playhead = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const tapStart = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [loop, setLoop] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);

  useEffect(() => {
    let id = 0;
    const update = () => {
      const content = track.current;
      const view = viewport.current;
      if (content && project.duration > 0) {
        const progress = Math.max(0, Math.min(1, clock.time / project.duration));
        const x = progress * content.scrollWidth;
        if (playhead.current) playhead.current.style.left = `${progress * 100}%`;
        if (clock.playing && autoFollow && view && content.scrollWidth > view.clientWidth) {
          const target = Math.max(0, Math.min(content.scrollWidth - view.clientWidth, x - view.clientWidth * 0.36));
          if (Math.abs(view.scrollLeft - target) > 2) view.scrollLeft += (target - view.scrollLeft) * 0.28;
        }
      }
      id = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(id);
  }, [clock, project.duration, autoFollow]);

  useEffect(() => {
    const l = project.lines.find(l => l.id === selected);
    clock.loop = loop && l?.start !== null && l?.start !== undefined && l.end !== null
      ? [Math.max(0, l.start + project.offset), Math.min(project.duration, l.end + project.offset)] : null;
  }, [loop, selected, project.lines, project.offset, project.duration, clock]);

  const pointerTime = (e: PointerEvent<HTMLDivElement>) => {
    const content = track.current;
    if (!content || !project.duration) return 0;
    const rect = content.getBoundingClientRect();
    return Math.max(0, Math.min(project.duration, (e.clientX - rect.left) / content.clientWidth * project.duration));
  };
  const seekAtPointer = (e: PointerEvent<HTMLDivElement>) => {
    const content = track.current;
    if (!content || !project.duration) return;
    const rect = content.getBoundingClientRect();
    const time = Math.max(0, Math.min(project.duration, (e.clientX - rect.left) / content.clientWidth * project.duration));
    clock.seek(time);
  };
  const startPrecisionScrub = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    clock.beginScrub();
    clock.previewSeek(pointerTime(e));
    setAutoFollow(false);
  };
  const movePrecisionScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) clock.previewSeek(pointerTime(e));
  };
  const endPrecisionScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const target = pointerTime(e);
    e.currentTarget.releasePointerCapture(e.pointerId);
    clock.finishScrub(target);
  };

  return <section className="timeline">
    <div className="timeline-heading">
      <span>{t('timeline.title')} <small>{t('timeline.hint')}</small></span>
      <div className="row">
        <button data-tooltip={autoFollow ? 'Auto-follow on' : 'Auto-follow off'} aria-label="Toggle timeline auto-follow" className={autoFollow ? 'active' : ''} onClick={() => setAutoFollow(v => !v)}><LocateFixed size={15}/></button>
        <button data-tooltip={t('timeline.loop')} aria-label={t('timeline.loop')} className={loop ? 'active' : ''} onClick={() => setLoop(!loop)}><Repeat2 size={16}/></button>
        <span className="divider"/>
        <button data-tooltip={t('timeline.zoomOut')} aria-label={t('timeline.zoomOut')} onClick={() => setZoom(Math.max(1, zoom - 0.5))}><ZoomOut size={15}/></button>
        <span className="mono tiny">{zoom * 100}%</span>
        <button data-tooltip={t('timeline.zoomIn')} aria-label={t('timeline.zoomIn')} onClick={() => setZoom(Math.min(5, zoom + 0.5))}><ZoomIn size={15}/></button>
      </div>
    </div>
    <div className="timeline-body">
      <div className="track-labels"><span>{t('timeline.time')}</span><span><AudioLines size={14}/>{t('timeline.audio')}</span><span><Type size={14}/>{t('timeline.lyrics')}</span></div>
      <div className="timeline-scroll" ref={viewport} onScroll={() => { if (clock.playing && autoFollow) setAutoFollow(false); }}>
        <div className="tracks" style={{ width: `${zoom * 100}%` }} ref={track}
          onPointerDown={e => {
            if ((e.target as HTMLElement).closest('button,.playhead')) return;
            tapStart.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
          }}
          onPointerUp={e => {
            const start = tapStart.current;
            tapStart.current = null;
            if (!start || start.pointerId !== e.pointerId) return;
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) {
              seekAtPointer(e);
              setAutoFollow(true);
            }
          }}
          onPointerCancel={() => { tapStart.current = null; }}>
          <div className="ruler">{Array.from({ length: 11 }, (_, i) => <span key={i} style={{ left: `${i * 10}%` }}>{timeLabel(project.duration * i / 10).slice(0, 5)}</span>)}</div>
          <div className="wave-track"><svg viewBox="0 0 1200 48" preserveAspectRatio="none" aria-label={t('timeline.audio')}>{peaks.map((p, i) => <line key={i} x1={i * 1200 / peaks.length} x2={i * 1200 / peaks.length} y1={24 - p * 21} y2={24 + p * 21} stroke="currentColor" strokeWidth="1.3"/>)}</svg><span>{project.audioName || `${t('editor.demoAudio')}.wav`}</span></div>
          <div className="lyric-track">{project.lines.map(l => l.start === null || l.end === null ? null : <button key={l.id} title={l.text} className={selected === l.id ? 'selected' : ''} style={{ left: `${Math.max(0, l.start + project.offset) / project.duration * 100}%`, width: `${Math.max(0.1, Math.min(project.duration, l.end + project.offset) - Math.max(0, l.start + project.offset)) / project.duration * 100}%` }} onClick={() => { select(l.id); clock.seek(l.start! + project.offset); setAutoFollow(true); }}>{l.text}</button>)}</div>
          <div className="playhead" ref={playhead} onPointerDown={startPrecisionScrub} onPointerMove={movePrecisionScrub} onPointerUp={endPrecisionScrub} onPointerCancel={endPrecisionScrub}><span/></div>
        </div>
      </div>
    </div>
  </section>;
}

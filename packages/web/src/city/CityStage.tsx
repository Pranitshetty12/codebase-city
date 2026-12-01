import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import type { Report } from '@codecity/api';
import { fileName, plural } from '../lib/format.ts';
import { tokensOf } from '../lib/theme.ts';
import type { Theme } from '../lib/theme.ts';
import type { Moment } from '../lib/moment.ts';
import { cityData } from './model.ts';
import { CityScene } from './scene.ts';
import type { Label, Mover } from './scene.ts';

export interface StageHandle {
  scene: () => CityScene | null;
  flyTo: (ids: readonly string[] | null) => void;
}

export interface StageProps {
  report: Report;
  theme: Theme;
  moment: Moment;
  focus: ReadonlySet<string> | null;
  flat?: boolean;
  cracks?: boolean;
  selected?: string | null;
  route?: readonly string[];
  /** Buildings to keep in view. */
  frame?: readonly string[] | null;
  sizes?: ReadonlyMap<string, number>;
  playing?: boolean;
  time?: number;
  speed?: number;
  onTime?: (time: number) => void;
  onPick?: (id: string | null) => void;
  label: string;
  ref?: Ref<StageHandle>;
}

const NO_ROUTE: readonly string[] = [];

/** The three-dimensional model, its labels and its tooltip. */
export function CityStage(props: StageProps) {
  const { report, theme, moment, focus, flat = false, cracks = true, selected = null, route = NO_ROUTE, frame = null, sizes, playing = false, time = 0, speed = 1, onTime, onPick, label } = props;
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labelLayer = useRef<HTMLDivElement>(null);
  const scene = useRef<CityScene | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const picked = useRef(onPick);
  picked.current = onPick;
  const ticked = useRef(onTime);
  ticked.current = onTime;

  // Labels are placed by hand: they move with the camera on every frame.
  const drawLabels = useCallback((labels: readonly Label[]) => {
    const layer = labelLayer.current;
    if (!layer) return;
    while (layer.childElementCount < labels.length) {
      const item = document.createElement('div');
      item.append(document.createElement('span'), document.createElement('i'));
      layer.append(item);
    }
    [...layer.children].forEach((child, i) => {
      const item = child as HTMLElement;
      const data = labels[i];
      item.style.visibility = data ? 'visible' : 'hidden';
      if (!data) return;
      const wanted = `city-label ${data.kind}${data.burning ? ' burning' : ''}${data.selected ? ' selected' : ''}${data.unknown ? ' unknown' : ''}`;
      if (item.className !== wanted) item.className = wanted;
      const [text, note] = item.children as unknown as [HTMLElement, HTMLElement];
      if (text.textContent !== data.text) text.textContent = data.text;
      if (note.textContent !== (data.note ?? '')) note.textContent = data.note ?? '';
      item.style.transform = `translate(${data.x}px, ${data.y}px) translate(-50%, -100%)`;
    });
  }, []);

  useEffect(() => {
    if (!canvas.current || !holder.current) return;
    let made: CityScene;
    try {
      made = new CityScene(canvas.current, tokensOf(theme), {
        pick: (id) => picked.current?.(id),
        hover: (id, x, y) => setHover((old) => (id === null ? (old === null ? old : null) : { id, x, y })),
        labels: drawLabels,
      });
    } catch (error) {
      setBroken((error as Error).message);
      return;
    }
    scene.current = made;
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('measure')) (window as unknown as { city?: CityScene }).city = made;
    const watch = new ResizeObserver(([entry]) => made.resize(entry!.contentRect.width, entry!.contentRect.height));
    watch.observe(holder.current);
    made.resize(holder.current.clientWidth, holder.current.clientHeight);
    return () => {
      watch.disconnect();
      made.dispose();
      scene.current = null;
    };
    // The scene is made once. Themes and data arrive through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = useMemo(() => cityData(report, sizes), [report, sizes]);
  const firstFlight = useRef(true);
  useEffect(() => {
    scene.current?.setData(data);
  }, [data]);
  useEffect(() => {
    scene.current?.setTheme(tokensOf(theme));
  }, [theme]);
  useEffect(() => {
    scene.current?.setState({ focus, flat, requests: moment.requests, failed: moment.failed, burning: moment.burning, selected, route, cracks }, firstFlight.current);
  }, [data, focus, flat, moment, selected, route, cracks]);
  const frameKey = frame?.join('|') ?? '';
  useEffect(() => {
    scene.current?.flyTo(frame, { instant: firstFlight.current });
    firstFlight.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, flat, report.id]);

  const moves = useMemo<Mover[]>(() => {
    const patterns = report.patterns.map((pattern) => pattern.map((id) => data.index.get(id) ?? -1).filter((i) => i >= 0));
    return report.moves.map(([at, pattern, failed]) => ({ at: report.from + at, path: patterns[pattern] ?? [], failed: failed === 1 }));
  }, [report, data]);
  useEffect(() => {
    scene.current?.setMoves(moves, { playing, time, speed, onTick: (now) => ticked.current?.(now) });
    // While it plays, the scene owns the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves, playing, speed]);

  useImperativeHandle(props.ref, () => ({ scene: () => scene.current, flyTo: (ids) => scene.current?.flyTo(ids) }), []);

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const city = scene.current;
    if (!city || event.ctrlKey || event.metaKey || event.altKey) return;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => (event.shiftKey ? city.turn(0.2) : city.pan(-1, 0)), ArrowRight: () => (event.shiftKey ? city.turn(-0.2) : city.pan(1, 0)),
      ArrowUp: () => city.pan(0, -1), ArrowDown: () => city.pan(0, 1), '+': () => city.zoom(0.8), '=': () => city.zoom(0.8), '-': () => city.zoom(1.25), '0': () => city.flyTo(frame),
      Escape: () => picked.current?.(null),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const plot = hover ? data.plots[data.index.get(hover.id) ?? -1] : undefined;
  return (
    <div ref={holder} className="stage" role="application" tabIndex={0} aria-label={`${label} Arrow keys move, shift and arrows turn, plus and minus zoom, 0 resets. The list view holds the same information.`} onKeyDown={onKeyDown}>
      <canvas ref={canvas} className="block size-full touch-none" aria-hidden="true" />
      <div ref={labelLayer} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true" />
      {broken && <p className="absolute inset-0 grid place-items-center p-6 text-center text-ink2">This browser cannot draw the model ({broken}). The list view holds the same information.</p>}
      {plot && hover && (
        <div className="tip" style={{ left: Math.min(hover.x + 14, Math.max(0, (holder.current?.clientWidth ?? 0) - 250)), top: hover.y + 14 }} role="status">
          <b>{fileName(plot.path)}</b>
          <span className="text-ink2">{plot.table ? 'Database table' : plot.district}</span>
          {plot.unknown ? (
            <span>Unknown: this file could not be read, so nothing is claimed about it.</span>
          ) : (
            <>
              <span>{moment.requests.has(plot.id) ? `${plural(moment.requests.get(plot.id)!, 'request')} ran here${moment.failed.get(plot.id) ? `, ${moment.failed.get(plot.id)} of them failed` : ''}` : 'No signal: no recorded request ran here'}</span>
              {plot.risk !== null && <span>Risk {plot.risk} of 100{plot.risk >= 75 ? ', drawn cracked' : ''}</span>}
              {!plot.table && <span>{plural(plot.lines, 'line')}, {plural(plot.floors, 'function')}</span>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

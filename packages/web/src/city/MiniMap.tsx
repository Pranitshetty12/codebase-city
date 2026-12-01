import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { CityData } from './model.ts';
import type { StageHandle } from './CityStage.tsx';

/** The whole city from above, with the part in view. Click to go there. */
export function MiniMap({ data, burning, stage }: { data: CityData; burning: ReadonlySet<string>; stage: RefObject<StageHandle | null> }) {
  const [view, setView] = useState<{ x: number; z: number; reach: number } | null>(null);
  const last = useRef('');
  useEffect(() => {
    const timer = setInterval(() => {
      const now = stage.current?.scene()?.view ?? null;
      const key = now ? `${now.x.toFixed(1)} ${now.z.toFixed(1)} ${now.reach.toFixed(1)}` : '';
      if (key === last.current) return;
      last.current = key;
      setView(now);
    }, 200);
    return () => clearInterval(timer);
  }, [stage]);
  const r = data.radius;
  return (
    <svg
      width="150" height="150" viewBox={`${data.center.x - r} ${data.center.z - r} ${r * 2} ${r * 2}`} className="cursor-pointer border border-line bg-panel" role="img" aria-label="Small map of the city"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        stage.current?.scene()?.lookAt(data.center.x - r + ((event.clientX - box.left) / box.width) * r * 2, data.center.z - r + ((event.clientY - box.top) / box.height) * r * 2);
      }}
    >
      {data.blocks.map((block) => <rect key={`${block.x},${block.z}`} x={block.x - 1.7} y={block.z - 1.7} width="3.4" height="3.4" fill="color-mix(in oklab, var(--ink) 14%, transparent)" />)}
      {data.plots.filter((plot) => burning.has(plot.id)).map((plot) => <rect key={plot.id} x={plot.x - 0.9} y={plot.z - 0.9} width="1.8" height="1.8" fill="var(--fire)" />)}
      {view && <rect x={view.x - view.reach} y={view.z - view.reach} width={view.reach * 2} height={view.reach * 2} fill="none" stroke="var(--plan)" strokeWidth={r / 40} />}
    </svg>
  );
}

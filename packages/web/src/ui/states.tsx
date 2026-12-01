import type { ReactNode } from 'react';

export function Loading({ text = 'Reading the report' }: { text?: string }) {
  return (
    <div className="page grid min-h-[50vh] place-items-center" role="status">
      <p className="flex items-center gap-3 text-ink2">
        <svg width="36" height="28" viewBox="0 0 36 28" aria-hidden="true"><path d="M1 27h34M4 27V16h7v11M13 27V5h9v22M24 27V13h7v14" fill="none" stroke="currentColor" strokeWidth="1.5" pathLength="1" strokeDasharray="1" className="motion-safe:animate-[draw_1.4s_ease-in-out_infinite]" /></svg>
        {text}
      </p>
      <style>{'@keyframes draw{0%{stroke-dashoffset:1}60%,100%{stroke-dashoffset:0}}'}</style>
    </div>
  );
}

export function Problem({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="page grid min-h-[50vh] content-center justify-items-start gap-4" role="alert">
      <h1 className="text-xl">{title}</h1>
      <p className="max-w-[60ch] text-ink2">{detail}</p>
      {action}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 border border-dashed border-line p-6">
      <p className="font-semibold">{title}</p>
      <div className="max-w-[68ch] text-ink2">{children}</div>
    </div>
  );
}

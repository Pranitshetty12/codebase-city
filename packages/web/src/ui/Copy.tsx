import { useState } from 'react';

export function CopyButton({ text, label = 'Copy', done = 'Copied', main = false }: { text: string; label?: string; done?: string; main?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('failed');
    }
    setTimeout(() => setState('idle'), 2400);
  };
  return (
    <button type="button" className={main ? 'btn main' : 'btn'} onClick={() => void copy()}>
      <span aria-live="polite">{state === 'done' ? done : state === 'failed' ? 'Select the text and copy it' : label}</span>
    </button>
  );
}

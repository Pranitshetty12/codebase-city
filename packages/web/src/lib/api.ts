import { useEffect, useState } from 'react';
import type { Report } from '@codecity/api';

export interface Summary {
  id: string;
  title: string;
  kind: string;
  hero: boolean;
  source: 'recorded' | 'live';
  from: number;
  to: number;
  requests: number;
  failed: number;
  findings: { id: string; sentence: string; label: string; state: string }[];
  noise: number;
}

export type Loaded<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T };

const cache = new Map<string, Promise<unknown>>();

async function request<T>(path: string): Promise<T> {
  const response = await fetch(path);
  const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || body === null) throw new Error(body?.message ?? `The server answered with ${response.status}`);
  return body;
}

export function load<T>(path: string): Promise<T> {
  let known = cache.get(path) as Promise<T> | undefined;
  if (!known) {
    known = request<T>(path);
    cache.set(path, known);
    known.catch(() => cache.delete(path));
  }
  return known;
}

export function useLoad<T>(path: string | null): Loaded<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [value, setValue] = useState<{ path: string | null; loaded: Loaded<T> }>({ path: null, loaded: { state: 'loading' } });
  useEffect(() => {
    if (path === null) return;
    let current = true;
    load<T>(path).then(
      (data) => current && setValue({ path, loaded: { state: 'ready', data } }),
      (error: Error) => current && setValue({ path, loaded: { state: 'error', message: error.message } }),
    );
    return () => {
      current = false;
    };
  }, [path, attempt]);
  const loaded: Loaded<T> = value.path === path ? value.loaded : { state: 'loading' };
  return { ...loaded, retry: () => { setValue({ path: null, loaded: { state: 'loading' } }); setAttempt((n) => n + 1); } };
}

export const useReport = (id: string | null): ReturnType<typeof useLoad<Report>> => useLoad<Report>(id === null ? null : `/api/reports/${encodeURIComponent(id)}`);
export const useReports = (): ReturnType<typeof useLoad<{ reports: Summary[]; live: boolean }>> => useLoad('/api/reports');

export async function saveMark(id: string, mark: 'real' | 'not-useful' | null): Promise<void> {
  const response = await fetch(`/api/marks/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mark }) });
  if (!response.ok) throw new Error('The mark could not be saved');
  cache.delete('/api/marks');
}

import type { Window } from '@codecity/correlator';

const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const CLOCK_SECONDS = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const clock = (at: number): string => CLOCK.format(at);
export const clockSeconds = (at: number): string => CLOCK_SECONDS.format(at);
export const day = (at: number | string): string => DAY.format(typeof at === 'string' ? Date.parse(at) : at);
export const short = (hash: string): string => hash.slice(0, 7);
export const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/^table:/, '');
export const folder = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** A failure rate in words. No requests means nobody knows, not 0%. */
export function rate(window: Window): string {
  if (window.requests === 0) return 'Not measured';
  const value = (window.failed / window.requests) * 100;
  return value === 0 ? '0%' : value < 1 ? 'under 1%' : `${Math.round(value)}%`;
}

export const ofTotal = (window: Window): string => (window.requests === 0 ? 'no requests' : `${window.failed} of ${window.requests} failed`);
export const ms = (value: number): string => (value < 10 ? `${value.toFixed(1)} ms` : value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(2)} s`);

import { invalid } from './errors.ts';

export function positiveInt(value: unknown, name: string, max = 1000): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) throw invalid(`${name} must be a whole number from 1 to ${max}`);
  return value;
}

export function text(value: unknown, name: string, max = 200): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) throw invalid(`${name} is required`);
  return value.trim();
}

export function email(value: unknown): string {
  const address = text(value, 'email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw invalid('That email address does not look right');
  return address;
}

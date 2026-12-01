import { useEffect, useState } from 'react';
import { call } from './api.ts';

export interface Loaded<T> {
  data: T | null;
  error: string | null;
}

export function useApi<T>(path: string | null): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ data: null, error: null });
  useEffect(() => {
    if (!path) return;
    let current = true;
    call<T>(path).then(
      (data) => current && setState({ data, error: null }),
      (error: Error) => current && setState({ data: null, error: error.message }),
    );
    return () => {
      current = false;
    };
  }, [path]);
  return state;
}

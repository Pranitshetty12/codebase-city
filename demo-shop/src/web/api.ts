export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...init.headers } });
  const body = (await response.json()) as T & { message?: string };
  if (!response.ok) throw new ApiError(response.status, body.message ?? 'Something went wrong');
  return body;
}

export const send = <T,>(method: 'POST' | 'PUT', path: string, body: unknown): Promise<T> => call<T>(path, { method, body: JSON.stringify(body) });

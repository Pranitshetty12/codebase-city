import { send } from './api.ts';

const KEY = 'fernhill-basket';

export const basketId = (): string | null => localStorage.getItem(KEY);

export async function ensureBasket(customerId: number): Promise<string> {
  const known = basketId();
  if (known) return known;
  const cart = await send<{ id: string }>('POST', '/api/carts', { customerId });
  localStorage.setItem(KEY, cart.id);
  return cart.id;
}

export const forgetBasket = (): void => localStorage.removeItem(KEY);

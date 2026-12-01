import { useState } from 'react';
import { Link } from 'react-router';
import { basketId } from '../basket.ts';
import { DiscountForm } from '../components/DiscountForm.tsx';
import { Money } from '../components/Money.tsx';
import { Status } from '../components/Status.tsx';
import { useApi } from '../useApi.ts';

interface Cart {
  items: { sku: string; quantity: number; lineCents: number }[];
}

interface Quote {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  shippingCents: number;
  totalCents: number;
}

export function Basket() {
  const id = basketId();
  const [version, setVersion] = useState(0);
  const cart = useApi<Cart>(id ? `/api/carts/${id}?v=${version}` : null);
  const quote = useApi<Quote>(id ? `/api/carts/${id}/quote?v=${version}` : null);
  if (!id) return <main><p>Your basket is empty.</p></main>;
  return (
    <main>
      <Status error={cart.error ?? quote.error} loading={!cart.data} />
      <ul>{cart.data?.items.map((item) => <li key={item.sku}>{item.quantity} × {item.sku} <Money cents={item.lineCents} /></li>)}</ul>
      {quote.data && <p>Total <Money cents={quote.data.totalCents} /></p>}
      <DiscountForm cartId={id} onApplied={() => setVersion((value) => value + 1)} />
      <Link to="/checkout">Check out</Link>
    </main>
  );
}

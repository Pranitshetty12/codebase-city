import { useState } from 'react';
import { useApi } from '../useApi.ts';
import { ProductCard } from './ProductCard.tsx';
import type { CardProduct } from './ProductCard.tsx';

export function SearchBox() {
  const [term, setTerm] = useState('');
  const { data } = useApi<{ items: CardProduct[] }>(term.length > 1 ? `/api/search?q=${encodeURIComponent(term)}` : null);
  return (
    <section>
      <label>
        Search <input value={term} onChange={(event) => setTerm(event.target.value)} />
      </label>
      <ul className="grid">{data?.items.map((item) => <ProductCard key={item.sku} product={item} />)}</ul>
    </section>
  );
}

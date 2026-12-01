import { useApi } from '../useApi.ts';
import { ProductCard } from '../components/ProductCard.tsx';
import type { CardProduct } from '../components/ProductCard.tsx';
import { SearchBox } from '../components/SearchBox.tsx';
import { Status } from '../components/Status.tsx';

export function Home() {
  const categories = useApi<{ slug: string; name: string }[]>('/api/categories');
  const products = useApi<{ items: CardProduct[] }>('/api/products?size=12');
  return (
    <main>
      <SearchBox />
      <p>{categories.data?.map((item) => item.name).join(', ')}</p>
      <Status error={products.error} loading={!products.data} />
      <ul className="grid">{products.data?.items.map((item) => <ProductCard key={item.sku} product={item} />)}</ul>
    </main>
  );
}

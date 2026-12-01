import { Link } from 'react-router';
import { useApi } from '../useApi.ts';

export function Recommendations({ sku }: { sku: string }) {
  const { data } = useApi<{ items: { sku: string; name: string }[] }>(`/api/products/${sku}/recommendations`);
  if (!data || data.items.length === 0) return null;
  return (
    <aside>
      <h2>On the same shelf</h2>
      <ul>{data.items.map((item) => <li key={item.sku}><Link to={`/products/${item.sku}`}>{item.name}</Link></li>)}</ul>
    </aside>
  );
}

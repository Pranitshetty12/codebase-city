import { useNavigate, useParams } from 'react-router';
import { send } from '../api.ts';
import { ensureBasket } from '../basket.ts';
import { Money } from '../components/Money.tsx';
import { Recommendations } from '../components/Recommendations.tsx';
import { Status } from '../components/Status.tsx';
import { useApi } from '../useApi.ts';

interface Product {
  sku: string;
  name: string;
  priceCents: number;
  inStock: boolean;
  rating: { average: number; count: number } | null;
}

export function ProductPage() {
  const { sku = '' } = useParams();
  const navigate = useNavigate();
  const { data, error } = useApi<Product>(`/api/products/${sku}`);
  const add = async (): Promise<void> => {
    const cartId = await ensureBasket(1);
    await send('POST', `/api/carts/${cartId}/items`, { sku, quantity: 1 });
    await navigate('/basket');
  };
  return (
    <main>
      <Status error={error} loading={!data} />
      {data && (
        <>
          <h1>{data.name}</h1>
          <Money cents={data.priceCents} />
          {data.rating && <p>{data.rating.average} from {data.rating.count} reviews</p>}
          <button type="button" disabled={!data.inStock} onClick={() => void add()}>Add to basket</button>
          <Recommendations sku={sku} />
        </>
      )}
    </main>
  );
}

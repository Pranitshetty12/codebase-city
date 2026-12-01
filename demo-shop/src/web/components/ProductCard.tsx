import { Link } from 'react-router';
import { Money } from './Money.tsx';

export interface CardProduct {
  sku: string;
  name: string;
  priceCents: number;
}

export function ProductCard({ product }: { product: CardProduct }) {
  return (
    <li>
      <Link to={`/products/${product.sku}`}>{product.name}</Link>
      <div>
        <Money cents={product.priceCents} />
      </div>
    </li>
  );
}

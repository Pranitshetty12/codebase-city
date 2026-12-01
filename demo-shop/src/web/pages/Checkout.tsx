import { useState } from 'react';
import { useNavigate } from 'react-router';
import { send } from '../api.ts';
import { basketId, forgetBasket } from '../basket.ts';

export function Checkout() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const pay = async (): Promise<void> => {
    try {
      const order = await send<{ orderId: string }>('POST', '/api/checkout', { cartId: basketId(), paymentMethod: 'card' });
      forgetBasket();
      await navigate(`/orders/${order.orderId}`);
    } catch (problem) {
      setError((problem as Error).message);
    }
  };
  return (
    <main>
      <h1>Check out</h1>
      <button type="button" onClick={() => void pay()}>Pay</button>
      {error && <p className="notice" role="alert">{error}</p>}
    </main>
  );
}

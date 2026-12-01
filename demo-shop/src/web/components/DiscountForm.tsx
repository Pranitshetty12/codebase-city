import { useState } from 'react';
import { send } from '../api.ts';

export function DiscountForm({ cartId, onApplied }: { cartId: string; onApplied: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const apply = async (): Promise<void> => {
    try {
      await send('PUT', `/api/carts/${cartId}/discount`, { code });
      onApplied();
    } catch (problem) {
      setError((problem as Error).message);
    }
  };
  return (
    <div>
      <label>
        Discount code <input value={code} onChange={(event) => setCode(event.target.value)} />
      </label>
      <button type="button" onClick={() => void apply()}>Apply</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

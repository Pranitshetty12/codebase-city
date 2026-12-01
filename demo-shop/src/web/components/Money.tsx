import { formatMoney } from '../../domain/money.ts';

export function Money({ cents }: { cents: number }) {
  return <span className="money">{formatMoney(cents)}</span>;
}

import { formatMXN } from '../utils/format';

interface MoneyProps {
  amount: number;
  privacyMode: boolean;
  showSign?: boolean;
  className?: string;
}

export function Money({ amount, privacyMode, showSign = false, className = '' }: MoneyProps) {
  return (
    <span
      className={`tabular-nums money-transition inline-block ${privacyMode ? 'privacy-blur' : ''} ${className}`}
      aria-label={privacyMode ? 'Cantidad oculta por modo privacidad' : undefined}
    >
      {formatMXN(amount, { showSign })}
    </span>
  );
}

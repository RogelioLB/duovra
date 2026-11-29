import type { Scalar } from '../../lib/widgets/contract';
import { tr } from '../../i18n';

export function widgetText(value: Scalar | null): string {
  if (value === null) return tr('Cálculo no disponible');
  if (typeof value === 'boolean') return value ? tr('Sí') : tr('No');
  return String(value);
}

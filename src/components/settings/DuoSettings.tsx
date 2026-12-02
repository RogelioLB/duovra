/**
 * Ajustes → Duo Mode (1.0.13; unificado en 1.0.15). Muestra el mismo panel que el botón Duo del
 * compositor, con la modalidad predeterminada en lugar de la de una conversación. Los permisos de
 * Codex son de cada conversación y se cambian desde ese panel.
 */
import type { ReactNode } from 'react';
import { Card } from '../ui/Controls';
import { useTr } from '../../i18n';
import { DuoConfigPanel } from '../duo/DuoConfigPanel';

export function DuoSettings({ header }: { header: ReactNode }) {
  useTr();
  return (
    <>
      {header}
      <Card>
        <DuoConfigPanel />
      </Card>
    </>
  );
}

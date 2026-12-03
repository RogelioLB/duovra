import { createContext, useContext, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { tr } from '../../i18n';

export const ExpandedVisualState = createContext<((open: boolean) => void) | null>(null);

/** Una sola raíz: promover el diálogo a la capa modal no remonta el artefacto ni sus controles. */
export function ExpandedVisual({ title, close, children, expanded = true }: {
  title: string; close: () => void; children: ReactNode; expanded?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const setExpanded = useContext(ExpandedVisualState);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.close();
    if (expanded) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-collapse-visual]')?.focus({ preventScroll: true });
    } else {
      // open no modal: participa en el flujo con los mismos descendientes y el mismo estado.
      dialog.setAttribute('open', '');
    }
    setExpanded?.(expanded);
    return () => { dialog.close(); setExpanded?.(false); };
  }, [expanded, setExpanded]);
  return <dialog ref={ref} className={expanded ? 'visual-expanded' : 'visual-embedded'}
    role={expanded ? 'dialog' : 'presentation'} aria-labelledby={expanded ? id : undefined}
    onCancel={(event) => { if (expanded) { event.preventDefault(); event.stopPropagation(); close(); } }}
    onClick={(event) => { if (expanded && event.target === event.currentTarget) close(); }}>
    {expanded && <span id={id} className="sr-only">{tr('{title} · Vista ampliada', { title })}</span>}
    {children}
  </dialog>;
}

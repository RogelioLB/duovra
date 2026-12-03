/** Aísla la interfaz oculta sin promover Preview a un dialog nativo: la WebView conserva su capa. */
export function isolatePreviewFocus(host: HTMLElement, origin: HTMLElement | null) {
  const background = Array.from(document.body.children)
    .filter((node): node is HTMLElement => node instanceof HTMLElement && node !== host)
    .map((node) => ({ node, inert: node.inert }));
  for (const { node } of background) node.inert = true;
  const controls = () => Array.from(host.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
  )).filter((node) => !node.closest('[inert], [hidden]') && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
  const keydown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || document.querySelector('dialog:modal')) return;
    const items = controls();
    const target = event.shiftKey ? items.at(-1) : items[0];
    if (target && (document.activeElement === (event.shiftKey ? items[0] : items.at(-1)) || !host.contains(document.activeElement))) {
      event.preventDefault();
      target.focus({ preventScroll: true });
    }
  };
  document.addEventListener('keydown', keydown);
  // Workbench puede seguir modal hasta el siguiente efecto de layout del padre.
  const entering = requestAnimationFrame(() => host.querySelector<HTMLElement>('[data-lp-expand]')?.focus({ preventScroll: true }));
  return () => {
    cancelAnimationFrame(entering);
    document.removeEventListener('keydown', keydown);
    for (const { node, inert } of background) node.inert = inert;
    requestAnimationFrame(() => { if (origin?.isConnected && !origin.closest('[inert]')) origin.focus({ preventScroll: true }); });
  };
}

/** Tauri destroys the window only after its async close listener returns unprevented. */
export function createWindowCloseGuard({ confirm, flush, report }: {
  confirm: () => boolean | Promise<boolean>;
  flush: () => Promise<void>;
  report: (error: unknown) => void;
}) {
  let closing = false;
  return async (event: { preventDefault(): void }) => {
    if (closing) { event.preventDefault(); return; }
    closing = true;
    try {
      if (!(await confirm())) { event.preventDefault(); return; }
      await flush();
    } catch (error) {
      event.preventDefault();
      report(error);
    } finally {
      closing = false;
    }
  };
}

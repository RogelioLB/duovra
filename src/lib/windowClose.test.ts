import { describe, expect, it, vi } from 'vitest';
import { createWindowCloseGuard } from './windowClose';

describe('cierre de ventana', () => {
  it('espera la persistencia, evita cierres simultáneos y permite reintentar un fallo', async () => {
    let reject!: (error: Error) => void;
    const flush = vi.fn().mockReturnValueOnce(new Promise<void>((_,fail)=>{ reject=fail; })).mockResolvedValue(undefined);
    const report=vi.fn();
    const guard=createWindowCloseGuard({confirm:()=>true,flush,report});
    const first={preventDefault:vi.fn()},second={preventDefault:vi.fn()};
    const closing=guard(first);
    await guard(second);
    expect(second.preventDefault).toHaveBeenCalledOnce();
    expect(first.preventDefault).not.toHaveBeenCalled();
    reject(new Error('SQLite'));
    await closing;
    expect(first.preventDefault).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledOnce();
    const retry={preventDefault:vi.fn()};
    await guard(retry);
    expect(retry.preventDefault).not.toHaveBeenCalled();
  });
  it('no guarda ni cierra si se cancela la confirmación',async()=>{
    const flush=vi.fn(),event={preventDefault:vi.fn()};
    await createWindowCloseGuard({confirm:()=>false,flush,report:vi.fn()})(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(flush).not.toHaveBeenCalled();
  });
});

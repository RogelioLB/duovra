/** Correlaciona resultados y errores asíncronos, incluso en cambios A → B → A. */
export class RequestEpoch {
  private token: symbol | null = null;

  begin(): symbol {
    const token = Symbol();
    this.token = token;
    return token;
  }

  isCurrent(token: symbol): boolean {
    return this.token === token;
  }

  get pending(): boolean {
    return this.token !== null;
  }

  finish(token: symbol): boolean {
    if (!this.isCurrent(token)) return false;
    this.invalidate();
    return true;
  }

  invalidate(): void {
    this.token = null;
  }
}

/**
 * Orden monótono de respuestas (DUO-AUD-0042): cada lectura recibe un número creciente y solo se
 * acepta una respuesta más reciente que la última aplicada. Una respuesta atrasada nunca
 * sustituye a otra posterior, y una intermedia que llega antes sí se muestra.
 */
export class ResponseOrder {
  private issued = 0;
  private applied = 0;

  next(): number {
    this.issued += 1;
    return this.issued;
  }

  accept(ticket: number): boolean {
    if (ticket <= this.applied) return false;
    this.applied = ticket;
    return true;
  }
}

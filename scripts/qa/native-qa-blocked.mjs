// 1.0.12: las rutas históricas que conectan CDP o ejecutan una CLI instalada
// no acreditan la identidad completa de la instancia antes de poder mutarla.
// No existe una excepción por variable de entorno, título, puerto o etiqueta.
// Reemplazar este bloqueo únicamente por un lanzador nativo propio que acredite
// perfil/SQLite/proyectos/cuentas/ejecutables/endpoints y distribución desactivada
// antes del arranque y antes de cualquier operación IPC.
throw Object.assign(new Error(
  'QA nativa histórica bloqueada: falta acreditación de aislamiento de 1.0.12. Use solo el arnés web supervisado o regresiones locales.',
), { code: 'QA_NATIVE_ISOLATION_REQUIRED' });

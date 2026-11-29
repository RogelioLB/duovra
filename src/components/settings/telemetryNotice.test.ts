import { describe, expect, it } from 'vitest';
import source from './TelemetryPrivacy.tsx?raw';

// Vitest vacía los CSS importados: se leen del disco (el proyecto no incluye los tipos de Node).
const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':'));
const css: string = fs.readFileSync('src/styles/telemetry-notice.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens: string = fs.readFileSync('src/styles/tokens.css', 'utf8');

describe('aviso de aceptación obligatoria: diseño y garantías', () => {
  it('un único «Aceptar y continuar» con el acento de Duovra y sin opción de rechazo', () => {
    expect(source).toMatch(/className="btn btn-primary telemetry-notice-accept"[^>]*>\{tr\('Aceptar y continuar'\)\}/);
    expect(source).not.toMatch(/telemetry-notice-decline|onDecline|Continuar sin estadísticas|Rechazar no limita/);
    const consent = source.match(/data-kind="consent">([\s\S]*?)<\/div>/)?.[1] ?? '';
    expect(consent.match(/<button/g)?.length).toBe(1);
    expect(consent).toMatch(/onClick=\{onAccept\}/);
    // El aviso fija el acento a la lima de marca Dominó, que es también el acento por defecto.
    expect(css).toMatch(/\.telemetry-notice\s*\{[^}]*--accent:\s*var\(--brand-lime\)/);
    expect(tokens).toMatch(/--brand-lime:\s*#c4f25a/i);
    expect(tokens).toMatch(/--hue:\s*196 242 90/);
    expect(tokens).toMatch(/--accent:\s*rgb\(var\(--hue\)\)/);
  });
  it('no introduce colores propios: solo variables del sistema (salvo el velo del fondo)', () => {
    const literals = [...css.matchAll(/#[0-9a-f]{3,8}\b|rgba?\((?!var\()[^)]*\)/gi)].map((m) => m[0]);
    expect(literals).toEqual(['rgb(6 7 10 / .58)']);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
  it('se centra por sí mismo pese al reset de Tailwind y se desplaza por dentro si falta altura', () => {
    const rule = css.match(/\.telemetry-notice\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/margin:\s*auto/);
    expect(rule).toMatch(/inset:\s*0/);
    expect(rule).toMatch(/max-height:\s*calc\(100dvh - 32px\)/);
    expect(css).toMatch(/\.telemetry-notice-panel\s*\{[^}]*overflow-y:\s*auto/);
  });
  it('el botón ocupa todo el ancho en ambos modos', () => {
    expect(css).toMatch(/\.telemetry-notice-actions\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).not.toMatch(/repeat\(2/);
  });
  it('ninguna opción está preseleccionada: el foco inicial va al panel, no a un botón', () => {
    expect(source).not.toMatch(/autoFocus/);
    expect(source).toMatch(/tabIndex=\{-1\}/);
    expect(source).toMatch(/panel\.current\?\.focus/);
  });
  it('Escape no cierra el aviso obligatorio ni acepta; en el informativo solo lo oculta en esta sesión', () => {
    const cancel = source.match(/onCancel=\{([^\n]*)\}>/)?.[1] ?? '';
    expect(cancel).toMatch(/preventDefault\(\)/);
    expect(cancel).toMatch(/if \(informative && !busy\) onDismiss\(\)/);
    expect(cancel).not.toMatch(/onAccept|setTelemetryConsent/);
  });
  it('tras un fallo al guardar, el mismo botón vuelve a intentar la aceptación', () => {
    expect(source).toContain("tr('No se pudo guardar la aceptación. Vuelve a intentarlo.')");
    expect(source).toMatch(/telemetry-notice-accept" disabled=\{busy\} onClick=\{onAccept\}/);
  });
  it('informa de que aceptar es necesario y de la retirada en Ajustes, sin afirmar anonimato', () => {
    expect(source).toContain("tr('Para usar Duovra es necesario aceptar el envío de estadísticas de uso y rendimiento, que nos ayudan a mejorar la aplicación.')");
    expect(source).toMatch(/Aceptarlas es necesario para usar Duovra/);
    expect(source).toMatch(/Puedes retirar el consentimiento en Ajustes/);
  });
  it('la política resumida está disponible dentro del aviso antes de decidir', () => {
    expect(source).toMatch(/tr\('Política de privacidad'\)/);
    // Recibe el régimen para distinguir lo automático de lo que requiere consentimiento.
    expect(source).toMatch(/<PolicyDetails\b[^>]*\/>/);
    expect(source).toMatch(/seudónimo, no anónimo/);
  });
});

describe('aviso informativo del régimen automático', () => {
  it('un único «Continuar» de ancho completo, en la lima de marca exacta', () => {
    expect(source).toMatch(/className="btn btn-primary telemetry-notice-accept telemetry-notice-continue"[^>]*>\{tr\('Continuar'\)\}/);
    // El mismo `--accent: var(--brand-lime)` del aviso cubre ambos modos: no hay un color aproximado ni el matiz del usuario.
    expect(css).not.toMatch(/\[data-kind='informative'\][^{]*\{[^}]*--accent/);
  });
  it('«Continuar» no puede servir como prueba de consentimiento', () => {
    const informative = source.match(/data-kind="informative">([\s\S]*?)<\/div>/)?.[1] ?? '';
    expect(informative).toMatch(/onContinue/);
    expect(informative).not.toMatch(/onAccept|setTelemetryConsent/);
    expect(source).toMatch(/onContinue=\{\(\) => void run\(acknowledgeTelemetryNotice\)\}/);
  });
  it('usa los textos acordados y no afirma anonimato', () => {
    for (const text of ['Ayúdanos a mejorar Duovra', 'Duovra recopila estadísticas de uso y rendimiento para mejorar la estabilidad, optimizar la aplicación y desarrollar nuevas funcionalidades.',
      'Estadísticas de uso y rendimiento', 'Sin recopilar tus conversaciones ni archivos', 'Datos protegidos y utilizados para mejorar Duovra', 'Continuar', 'Política de privacidad'])
      expect(source).toContain(`tr('${text}')`);
    expect(source).not.toMatch(/tr\('[^']*(completamente anónim|totalmente anónim|son anónimos)/i);
  });
  it('Ajustes no ofrece un interruptor de consentimiento para lo automático', () => {
    const card = source.slice(source.indexOf('export function TelemetryPrivacyCard'));
    expect(card).toMatch(/setTelemetryObjection\(true\)/);
    expect(card).toMatch(/tr\('Oponerme a las estadísticas automáticas'\)/);
    // El consentimiento solo aparece para las métricas que lo requieren.
    expect(card).toMatch(/consent\.length > 0 && /);
    for (const row of ['Estado del servicio', 'Finalidad', 'Conservación', 'Identificadores', 'Derechos', 'Contacto'])
      expect(card).toContain(`tr('${row}')`);
  });
});

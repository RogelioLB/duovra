import { describe, expect, it } from 'vitest';

// El reset de Tailwind pone `margin: 0` a todos los elementos y anula el `margin: auto` con el que el
// navegador centra un <dialog> modal: cada diálogo debe declarar su colocación (detectado al instalar
// el paquete real en Windows Sandbox, con el aviso de privacidad pegado a la esquina).
const sources = import.meta.glob('../../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
// Vitest vacía los CSS importados: se leen del disco (el proyecto no incluye los tipos de Node).
const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':'));
const folder = 'src/styles/';
const styles: string[] = (fs.readdirSync(folder) as string[]).filter((name) => name.endsWith('.css')).map((name) => fs.readFileSync(folder + name, 'utf8'));
const rules = [...styles.join('\n').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)];
// Solo cuenta una regla cuyo sujeto es la propia clase (`.x`, `.x[open]`), no sus descendientes ni ::backdrop.
const placedByCss = (name: string) => rules.some(([, selector, body]) =>
  selector.split(',').some((part) => new RegExp(`^\\.${name}(\\[[^\\]]*\\])*$`).test(part.trim()))
  && /(^|[;\s])(margin|inset)\s*:/.test(body));

describe('colocación de los diálogos modales', () => {
  const dialogs = Object.entries(sources).flatMap(([file, source]) =>
    [...source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').matchAll(/<dialog\s[\s\S]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/g)]
      .map((match) => ({ file, classes: (match[1] ?? match[2] ?? '').split(/\s+/).filter((name) => /^[\w-]+$/.test(name)) })));

  it('encuentra los diálogos de la aplicación', () => expect(dialogs.length).toBeGreaterThan(7));
  it.each(dialogs)('$file declara su colocación', ({ classes }) => {
    expect(classes.some((name) => /^m-/.test(name) || placedByCss(name))).toBe(true);
  });
});

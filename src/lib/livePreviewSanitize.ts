// Los datos del inspector proceden de una página no confiable. parse5 trabaja en
// memoria, sin crear nodos DOM, ejecutar scripts ni cargar recursos.
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';
import type { ElementInfo } from './livePreview';

type Parent = DefaultTreeAdapterTypes.ParentNode;
type Element = DefaultTreeAdapterTypes.Element;
const OMITTED = '[omitido]';
const allowedAttrs = new Set(['id', 'class', 'role', 'aria-label', 'name', 'type', 'href', 'src', 'alt',
  'placeholder', 'title', 'for', 'contenteditable', 'width', 'height', 'colspan', 'rowspan']);
const summaryAttrs = new Set(['role', 'aria-label', 'name', 'type', 'href', 'src', 'alt', 'placeholder', 'title', 'for']);
const fieldAttrs = new Set(['id', 'class', 'role', 'name', 'type']);
const fieldTags = new Set(['input', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'output']);
const discardTags = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed', 'noscript']);
const styleKeys = new Set(['display', 'position', 'box-sizing', 'width', 'height', 'margin', 'padding', 'gap', 'flex-direction',
  'justify-content', 'align-items', 'grid-template-columns', 'color', 'background-color', 'background-image',
  'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'border', 'border-radius',
  'box-shadow', 'opacity', 'transform', 'transition', 'animation', 'cursor', 'z-index', 'overflow']);

function cut(value: string, n: number): string {
  return value.length > n ? value.slice(0, n) + '…' : value;
}

export function inspectorUrl(raw: string, base?: string): string {
  if (!raw || raw === OMITTED) return OMITTED;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return OMITTED;
    url.username = ''; url.password = ''; url.search = ''; url.hash = '';
    return url.href;
  } catch { return OMITTED; }
}

const safeText = (value: string, max: number) => cut(value.replace(/https?:\/\/[^\s<>"']+/gi, (url) => inspectorUrl(url)), max);
const isElement = (node: DefaultTreeAdapterTypes.ChildNode): node is Element => 'tagName' in node;
function isField(node: Element): boolean {
  return fieldTags.has(node.tagName.toLowerCase()) ||
    node.attrs.some((attr) => attr.name === 'contenteditable' && attr.value.toLowerCase() !== 'false');
}

function sanitizeMarkup(raw: string, tag: string, base: string) {
  // El backend limita el objeto completo a 96 KiB. Ante un dato inválido o
  // demasiado grande, no incluir el HTML original como alternativa.
  const tree = parseFragment(raw.length <= 96 * 1024 ? raw : '', { scriptingEnabled: false });
  const stack: { parent: Parent; field: boolean; depth: number }[] = [{ parent: tree, field: fieldTags.has(tag), depth: 0 }];
  const text: string[] = [];
  let count = 0;
  while (stack.length) {
    const { parent, field, depth } = stack.pop()!;
    if (depth > 60 || count > 4000) { parent.childNodes = []; continue; }
    parent.childNodes = parent.childNodes.filter((child) => {
      count++;
      if (count > 4000) return false;
      if (!isElement(child)) {
        if (field || child.nodeName !== '#text' || !('value' in child)) return false;
        child.value = safeText(child.value, 2400);
        return true;
      }
      const childTag = child.tagName.toLowerCase();
      const hidden = field || isField(child);
      child.attrs = child.attrs.filter((attr) => {
        const name = attr.name.toLowerCase();
        if (attr.namespace || attr.prefix || !allowedAttrs.has(name)) return false;
        if (name === 'contenteditable') {
          attr.value = attr.value.toLowerCase() === 'false' ? 'false' : 'true';
          return true;
        }
        if (hidden && !fieldAttrs.has(name)) return false;
        attr.value = name === 'href' || name === 'src' ? cut(inspectorUrl(attr.value, base), 300) : safeText(attr.value, 300);
        return true;
      });
      if (hidden || discardTags.has(childTag)) {
        child.childNodes = [];
        if ('content' in child) (child as DefaultTreeAdapterTypes.Template).content.childNodes = [];
      } else {
        stack.push({ parent: child, field: false, depth: depth + 1 });
      }
      return true;
    });
  }
  const root = tree.childNodes.find(isElement);
  const attrs: Record<string, string> = {};
  if (root) for (const attr of root.attrs) {
    if (summaryAttrs.has(attr.name) && attr.value) attrs[attr.name] = cut(attr.value, 200);
  }
  // Recorrer en orden de documento tras sanear, sin confiar en el campo text
  // del resultado CDP (puede contener texto de descendientes sensibles).
  const nodes = [...tree.childNodes].reverse();
  while (nodes.length) {
    const node = nodes.pop()!;
    if (isElement(node)) nodes.push(...[...node.childNodes].reverse());
    else if (node.nodeName === '#text' && 'value' in node) text.push(node.value);
  }
  return { html: cut(serialize(tree).replace(/\s{2,}/g, ' '), 2400), attrs,
    text: cut(text.join(' ').replace(/\s+/g, ' ').trim(), 400) };
}

/** Segunda barrera antes de mostrar o enviar el resumen; no promete anonimizar texto libre. */
export function sanitizeElementInfo(info: ElementInfo): ElementInfo {
  const string = (value: unknown) => typeof value === 'string' ? value : '';
  const numeric = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const url = inspectorUrl(string(info.url));
  const tag = safeText(string(info.tag), 80).toLowerCase();
  const markup = sanitizeMarkup(string(info.html), tag, url);
  const styles = Object.fromEntries(Object.entries(info.styles ?? {}).filter(([key, value]) =>
    styleKeys.has(key) && typeof value === 'string' && !/url\s*\(|image-set\s*\(|https?:|data:|blob:|\\/i.test(value))
    .map(([key, value]) => [key, cut(value, 160)]));
  return {
    ...markup, tag, url, styles,
    id: string(info.id) ? safeText(string(info.id), 200) : null,
    classes: (Array.isArray(info.classes) ? info.classes : []).filter((value) => typeof value === 'string').slice(0, 12).map((value) => safeText(value, 200)),
    selector: safeText(string(info.selector), 800),
    component: string(info.component) ? safeText(string(info.component), 80) : null,
    source: string(info.source) ? safeText(string(info.source), 300) : null,
    frameworks: (Array.isArray(info.frameworks) ? info.frameworks : []).filter((name) => ['React', 'Vue', 'Svelte', 'Astro'].includes(name)).slice(0, 3),
    rect: { x: numeric(info.rect?.x), y: numeric(info.rect?.y), width: numeric(info.rect?.width), height: numeric(info.rect?.height) },
    viewport: { width: numeric(info.viewport?.width), height: numeric(info.viewport?.height), dpr: numeric(info.viewport?.dpr) },
    unique: info.unique === true, hasParent: info.hasParent === true, hasChild: info.hasChild === true,
  };
}

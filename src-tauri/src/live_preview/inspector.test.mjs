// Fixture sin navegador: ejecuta la función CDP real contra un DOM mínimo sintético.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('./inspector.js', import.meta.url), 'utf8');
const document = {
  baseURI: 'https://example.test/',
  location: { href: 'https://user:FIXTURE_PASSWORD@example.test/form?token=FIXTURE_QUERY#FIXTURE_FRAGMENT' },
  querySelectorAll: () => [1],
  defaultView: { getComputedStyle: () => ({ getPropertyValue: (key) => key === 'background-image'
    ? 'url("https://example.test/?token=FIXTURE_CSS")' : key === 'color' ? 'rgb(1, 2, 3)' : '' }),
    scrollX: 0, scrollY: 0, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1 },
};
const encode = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
class Text {
  constructor(value, type = 3) { this.nodeType = type; this.textContent = value; this.parentElement = null; }
  cloneNode() { return new Text(this.textContent, this.nodeType); }
  get outerHTML() { return this.nodeType === 3 ? encode(this.textContent) : '<!--' + this.textContent + '-->'; }
  remove() { this.parentElement.childNodes = this.parentElement.childNodes.filter((n) => n !== this); }
}
class Element {
  constructor(tag, attrs = {}, children = []) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.ownerDocument = document;
    this.attributes = Object.entries(attrs).map(([name, value]) => ({ name, value }));
    this.childNodes = children.map((child) => typeof child === 'string' ? new Text(child) : child);
    for (const child of this.childNodes) child.parentElement = this;
    if (tag === 'template') {
      const content = this.childNodes;
      this.childNodes = [];
      this.content = { childNodes: content, replaceChildren() { this.childNodes = []; } };
    }
  }
  get children() { return this.childNodes.filter((child) => child.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get id() { return this.getAttribute('id') || ''; }
  get classList() { return (this.getAttribute('class') || '').split(/\s+/).filter(Boolean); }
  getAttribute(name) { return this.attributes.find((attr) => attr.name === name)?.value ?? null; }
  hasAttribute(name) { return this.getAttribute(name) !== null; }
  setAttribute(name, value) {
    const attr = this.attributes.find((a) => a.name === name);
    if (attr) attr.value = value; else this.attributes.push({ name, value });
  }
  removeAttributeNode(attr) { this.attributes = this.attributes.filter((a) => a !== attr); }
  get textContent() { return this.childNodes.map((c) => c.nodeType === 8 ? '' : c.textContent).join(''); }
  set textContent(value) { this.childNodes = value ? [new Text(value)] : []; }
  get innerText() { return this.textContent; }
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    const attrs = this.attributes.map(({ name, value }) => ' ' + name + '="' + encode(value) + '"').join('');
    const children = this.content?.childNodes || this.childNodes;
    return '<' + tag + attrs + '>' + children.map((child) => child.outerHTML).join('') + '</' + tag + '>';
  }
  cloneNode() {
    const children = this.content?.childNodes || this.childNodes;
    return new Element(this.tagName.toLowerCase(), Object.fromEntries(this.attributes.map((a) => [a.name, a.value])), children.map((c) => c.cloneNode()));
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 40 }; }
}
const inspect = (element) => runInNewContext('(' + source + ')', { URL, window: {} }).call(element);

test('sanea padre y descendientes, sin alterar el original ni perder texto visible', () => {
  const textarea = new Element('textarea', { value: 'FIXTURE_VALUE', 'aria-label': 'FIXTURE_LABEL' }, ['FIXTURE_TEXTAREA']);
  const option = new Element('option', { selected: '', value: 'FIXTURE_OPTIONVAL' }, ['FIXTURE_OPTION']);
  const editable = new Element('span', {}, ['FIXTURE_EDIT']);
  const parent = new Element('form', { id: 'checkout', 'data-token': 'FIXTURE_DATA', action: '/?key=FIXTURE_ACTION' }, [
    new Element('p', {}, ['Texto visible']),
    textarea,
    new Element('select', {}, [option]),
    new Element('div', { contenteditable: 'true' }, [editable]),
    new Element('input', { type: 'password', value: 'FIXTURE_INPUT' }),
    new Element('script', {}, ['FIXTURE_SCRIPT']),
    new Element('style', {}, ['FIXTURE_STYLE']),
    new Element('template', {}, [new Element('input', { value: 'FIXTURE_TEMPLATE' })]),
    new Text('FIXTURE_COMMENT', 8),
    new Element('a', { href: '/next?token=FIXTURE_LINK#FIXTURE_HASH' }, ['Siguiente']),
    new Element('img', { src: 'data:image/png;base64,FIXTURE_IMAGE', srcset: '/?key=FIXTURE_SRCSET' }),
  ]);
  for (const element of [parent, textarea, option, editable]) {
    const result = inspect(element);
    assert.doesNotMatch(JSON.stringify(result), /FIXTURE_/);
    if (element === parent) {
      assert.match(result.html, /<textarea><\/textarea>/);
      assert.match(result.html, /<select><\/select>/);
      assert.match(result.html, /https:\/\/example.test\/next/);
      assert.match(result.text, /Texto visible/);
      assert.equal(result.styles.color, 'rgb(1, 2, 3)');
    } else assert.equal(result.text, '');
  }
  assert.match(parent.outerHTML, /FIXTURE_TEXTAREA/);
  assert.match(parent.outerHTML, /FIXTURE_TEMPLATE/);
  assert.equal(inspect(parent.children.at(-2)).attrs.href, 'https://example.test/next');
});

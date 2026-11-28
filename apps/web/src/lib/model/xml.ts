/*
 * A small non-validating XML reader for 3MF parts, because DOMParser does not exist in a Web
 * Worker. It keeps elements and attributes only (text, comments and processing instructions are
 * skipped) and checks what makes a document well-formed for this purpose: one root, matching tags,
 * quoted attributes, known entities. A DOCTYPE is refused, so no entity can ever be expanded
 * (3MF never declares one).
 */

export interface XmlElement {
  /** Qualified name as written, e.g. `p:path` style prefixes kept. */
  name: string;
  localName: string;
  /** Attribute values by qualified name, entities decoded. */
  attributes: Record<string, string>;
  children: XmlElement[];
  /** Namespace prefix → URI in scope here ('' for the default namespace); shared down the tree. */
  namespaces: Record<string, string>;
}

const TAG = /<([A-Za-z_][\w.:-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
const ATTRIBUTE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const CLOSE = /<\/([A-Za-z_][\w.:-]*)\s*>/y;
const ENTITY = /&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);|&/g;
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(ENTITY, (match, body: string | undefined) => {
    if (body === undefined) throw new Error(`XML: bare "&" in an attribute`);
    if (body.startsWith('#')) {
      const code = body[1] === 'x' ? Number.parseInt(body.slice(2), 16) : Number(body.slice(1));
      if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) throw new Error(`XML: bad ${match}`);
      return String.fromCodePoint(code);
    }
    const named = NAMED[body];
    if (named === undefined) throw new Error(`XML: unknown entity ${match}`);
    return named;
  });
}

const localOf = (name: string) => name.slice(name.indexOf(':') + 1);

function skip(text: string, from: number, end: string): number {
  const at = text.indexOf(end, from);
  if (at < 0) throw new Error('XML: unterminated markup');
  return at + end.length;
}

/** Parses a document and returns its root element; throws when it is not well-formed. */
export function parseXml(text: string): XmlElement {
  const stack: XmlElement[] = [];
  let root: XmlElement | undefined;
  let pos = 0;

  for (;;) {
    const lt = text.indexOf('<', pos);
    if (stack.length === 0 && text.slice(pos, lt < 0 ? text.length : lt).trim() !== '')
      throw new Error('XML: text outside the root element');
    if (lt < 0) break;

    if (text.startsWith('<?', lt)) pos = skip(text, lt + 2, '?>');
    else if (text.startsWith('<!--', lt)) pos = skip(text, lt + 4, '-->');
    else if (text.startsWith('<![CDATA[', lt)) {
      if (stack.length === 0) throw new Error('XML: CDATA outside the root element');
      pos = skip(text, lt + 9, ']]>');
    } else if (text.startsWith('<!', lt)) throw new Error('XML: DOCTYPE and declarations are not read');
    else if (text.startsWith('</', lt)) {
      CLOSE.lastIndex = lt;
      const match = CLOSE.exec(text);
      const open = stack.pop();
      if (!match || !open || open.name !== match[1]) throw new Error('XML: mismatched closing tag');
      pos = CLOSE.lastIndex;
    } else {
      TAG.lastIndex = lt;
      const match = TAG.exec(text);
      if (!match) throw new Error('XML: malformed tag');
      pos = TAG.lastIndex;
      const name = match[1] as string;
      const attributes: Record<string, string> = Object.create(null);
      const parent = stack.at(-1);
      let namespaces = parent?.namespaces ?? (Object.create(null) as Record<string, string>);
      let ownScope = false;
      for (const [, key, double, single] of (match[2] ?? '').matchAll(ATTRIBUTE)) {
        const value = decode(double ?? single ?? '');
        attributes[key as string] = value;
        if (key === 'xmlns' || key?.startsWith('xmlns:')) {
          if (!ownScope) {
            namespaces = Object.assign(Object.create(null), namespaces) as Record<string, string>;
            ownScope = true;
          }
          namespaces[key === 'xmlns' ? '' : key.slice(6)] = value;
        }
      }
      const element: XmlElement = { name, localName: localOf(name), attributes, children: [], namespaces };
      if (parent) parent.children.push(element);
      else if (root) throw new Error('XML: more than one root element');
      else root = element;
      if (match[3] !== '/') stack.push(element);
    }
  }

  if (!root) throw new Error('XML: no root element');
  if (stack.length > 0) throw new Error('XML: unclosed element');
  return root;
}

export const attr = (element: XmlElement, name: string): string | undefined => element.attributes[name];

/** An attribute in namespace `ns` by local name, whatever prefix the document gave it. */
export function attrNS(element: XmlElement, ns: string, local: string): string | undefined {
  for (const name in element.attributes) {
    const colon = name.indexOf(':');
    if (colon < 0 || name.slice(colon + 1) !== local) continue;
    if (element.namespaces[name.slice(0, colon)] === ns) return element.attributes[name];
  }
  return undefined;
}

export const childrenNamed = (parent: XmlElement, localName: string) =>
  parent.children.filter((child) => child.localName === localName);

/** Every element below `root` (not `root` itself) with this local name, in document order. */
export function descendants(root: XmlElement, localName: string): XmlElement[] {
  const found: XmlElement[] = [];
  const pending: XmlElement[] = [...root.children].reverse();
  for (let next = pending.pop(); next; next = pending.pop()) {
    if (next.localName === localName) found.push(next);
    for (let i = next.children.length - 1; i >= 0; i--) pending.push(next.children[i] as XmlElement);
  }
  return found;
}

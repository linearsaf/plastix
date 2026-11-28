import { describe, expect, it } from 'vitest';
import { attr, attrNS, childrenNamed, descendants, parseXml } from './xml.ts';

describe('parseXml', () => {
  it('reads elements, attributes and children in document order', () => {
    const root = parseXml(
      '<?xml version="1.0"?><!-- c --><model unit="inch"><a id="1"/><b><a id="2" note=\'x > y\'></a></b></model>',
    );

    expect(root.localName).toBe('model');
    expect(attr(root, 'unit')).toBe('inch');
    expect(descendants(root, 'a').map((a) => attr(a, 'id'))).toEqual(['1', '2']);
    expect(childrenNamed(root, 'a')).toHaveLength(1);
    expect(attr(descendants(root, 'a')[1] as never, 'note')).toBe('x > y');
    expect(attr(root, 'missing')).toBeUndefined();
  });

  it('decodes entities in attribute values', () => {
    const root = parseXml('<r v="a &amp; b &lt;&gt; &quot;&apos; &#65;&#x42;"/>');

    expect(attr(root, 'v')).toBe('a & b <> "\' AB');
  });

  it('resolves namespaced attributes by namespace, whatever the prefix', () => {
    const root = parseXml(
      '<model xmlns="urn:core" xmlns:q="urn:prod"><c q:path="/3D/x.model"/><d xmlns:p="urn:other" p:path="no"/></model>',
    );
    const [c, d] = root.children;

    expect(root.localName).toBe('model');
    expect(attrNS(c as never, 'urn:prod', 'path')).toBe('/3D/x.model');
    expect(attrNS(d as never, 'urn:prod', 'path')).toBeUndefined();
    expect(attr(d as never, 'p:path')).toBe('no');
  });

  it('rejects XML that is not well-formed', () => {
    expect(() => parseXml('<a><b></a>')).toThrow();
    expect(() => parseXml('<a>')).toThrow();
    expect(() => parseXml('<a/><b/>')).toThrow();
    expect(() => parseXml('<a v="&bogus;"/>')).toThrow();
    expect(() => parseXml('not xml')).toThrow();
    expect(() => parseXml('<!DOCTYPE a [<!ENTITY x "y">]><a/>')).toThrow();
  });
});

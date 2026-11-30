import { describe, expect, it } from 'vitest';
import { buildGallerySlides, isRenderKey } from './gallery-slides.ts';

const photo = (key: string) => ({ kind: 'photo', key, isRender: false });

describe('buildGallerySlides', () => {
  it('puts the viewer second and keeps at most three supporting photos', () => {
    expect(buildGallerySlides(['a', 'b', 'c', 'd', 'e', 'f'], true)).toEqual([
      photo('a'),
      { kind: 'viewer' },
      photo('b'),
      photo('c'),
      photo('d'),
    ]);
  });

  it('handles one photo with a preview', () => {
    expect(buildGallerySlides(['a'], true)).toEqual([photo('a'), { kind: 'viewer' }]);
  });

  it('uses a placeholder when there is no photo', () => {
    expect(buildGallerySlides([], true)).toEqual([{ kind: 'placeholder' }, { kind: 'viewer' }]);
    expect(buildGallerySlides([], false)).toEqual([{ kind: 'placeholder' }]);
  });

  it('lists photos only without a preview', () => {
    expect(buildGallerySlides(['a', 'b'], false)).toEqual([photo('a'), photo('b')]);
  });

  it('flags renders', () => {
    expect(isRenderKey('catalog/renders/x.png')).toBe(true);
    expect(isRenderKey('catalog/photos/x.png')).toBe(false);
    expect(buildGallerySlides(['catalog/renders/x.png'], false)).toEqual([
      { kind: 'photo', key: 'catalog/renders/x.png', isRender: true },
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { cumulativeQuery, parseLibraryParams } from './library-query.ts';

describe('cumulativeQuery', () => {
  it('collapses pages into one request', () => {
    expect(cumulativeQuery({ urut: 'populer', halaman: 3, batas: 18 })).toMatchObject({
      halaman: 1,
      batas: 54,
    });
  });

  it('caps the batch size', () => {
    expect(cumulativeQuery({ urut: 'populer', halaman: 100, batas: 48 }).batas).toBe(240);
  });
});

describe('parseLibraryParams', () => {
  it('parses page, limit and category', () => {
    expect(parseLibraryParams(new URLSearchParams('halaman=2&batas=1&kategori=gadget'))).toEqual({
      halaman: 2,
      batas: 1,
      kategori: 'gadget',
      urut: 'populer',
    });
  });

  it('accepts a cumulative batch size', () => {
    expect(parseLibraryParams(new URLSearchParams('batas=54')).batas).toBe(54);
  });
});

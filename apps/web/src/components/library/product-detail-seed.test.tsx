import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import id from '../../../messages/id.json';
import type { CatalogProductDetail, ProductSliceOption } from '../../lib/server/library.ts';
import { ProductDetail } from './product-detail.tsx';

const galleryMaterials = vi.hoisted(() => [] as string[]);
vi.mock('./product-gallery.tsx', () => ({
  ProductGallery: (props: { materialCode: string }) => {
    galleryMaterials.push(props.materialCode);
    return null;
  },
}));
vi.mock('./product-configurator.tsx', () => ({ ProductConfigurator: () => null }));

const combo = (materialCode: string, cheapestPriceIdr: number): ProductSliceOption => ({
  materialCode,
  materialName: materialCode,
  supportsMultiColor: false,
  presetCode: 'standar',
  presetName: 'Standar',
  layerHeightMm: 0.2,
  infillPercent: 15,
  weightG: 30,
  slotCount: 1,
  slotWeightsG: [30],
  printTimeSeconds: 3600,
  cheapestPriceIdr,
  timeCorrectionFactor: 1,
  filaments: [],
});

describe('ProductDetail seed', () => {
  it('starts the gallery on the configurator default (cheapest) material, not the first listed', () => {
    const product = {
      title: 'Kotak',
      titleEn: null,
      description: 'Kotak.',
      descriptionEn: null,
      photos: [],
      previewStorageKey: null,
      dimensionsMm: null,
      categories: [],
      attribution: null,
      combinations: [combo('PETG', 40_000), combo('PLA', 25_000)],
    } as unknown as CatalogProductDetail;

    render(
      <NextIntlClientProvider locale="id" messages={id}>
        <ProductDetail product={product} />
      </NextIntlClientProvider>,
    );

    expect(galleryMaterials[0]).toBe('PLA');
  });
});

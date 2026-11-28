import { describe, expect, it } from 'vitest';
import { create3mfEntryFilter, MAX_ARCHIVE_BYTES, MAX_ENTRY_BYTES, wanted3mfEntry } from './read-3mf.ts';

describe('wanted3mfEntry & create3mfEntryFilter', () => {
  it('accepts model, rels and Metadata/*.config entries under MAX_ENTRY_BYTES', () => {
    expect(wanted3mfEntry({ name: '3D/3dmodel.model', originalSize: 1024 })).toBe(true);
    expect(wanted3mfEntry({ name: '_rels/.rels', originalSize: 512 })).toBe(true);
    expect(wanted3mfEntry({ name: 'Metadata/model_settings.config', originalSize: 4096 })).toBe(true);
    expect(wanted3mfEntry({ name: 'Metadata/plate_1.png', originalSize: 4096 })).toBe(false);
    expect(wanted3mfEntry({ name: '3D/3dmodel.model', originalSize: MAX_ENTRY_BYTES + 1 })).toBe(false);
  });

  it('rejects entries whose cumulative inflated size exceeds MAX_ARCHIVE_BYTES', () => {
    const filter = create3mfEntryFilter(MAX_ARCHIVE_BYTES);
    const halfPlus = Math.floor(MAX_ARCHIVE_BYTES / 2) + 1;
    expect(filter({ name: '3D/Objects/part_1.model', originalSize: halfPlus })).toBe(true);
    expect(filter({ name: '3D/Objects/part_2.model', originalSize: halfPlus })).toBe(false);
    expect(filter({ name: 'Metadata/model_settings.config', originalSize: 256 })).toBe(true);
  });
});

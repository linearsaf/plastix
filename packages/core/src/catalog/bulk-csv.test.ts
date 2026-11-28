import { describe, expect, it } from 'vitest';
import { parseBulkImportCsv, slugifyTitle } from './bulk-csv.ts';

describe('slugifyTitle', () => {
  it('normalizes accents, symbols and length into clean URL slugs', () => {
    expect(slugifyTitle('Stand HP Meja (V2) — Minimalis!')).toBe('stand-hp-meja-v2-minimalis');
    expect(slugifyTitle('Café Holder').length).toBeLessThanOrEqual(80);
  });
});

describe('parseBulkImportCsv', () => {
  it('parses RFC-4180 CSV rows with quoted commas, bilingual fields and semicolons', () => {
    const csv = [
      '\uFEFFfilename,title,title_en,slug,description,description_en,primary_category_slug,secondary_category_slug,tags,allowed_materials,purpose,assembly_type,size_class,is_scalable,min_scale_pct,max_scale_pct,needs_support,design_source,license_type,creator_name,original_title,source_url,license_version,retrieved_at,proof_filename,photo_filenames,is_modified,modification_notes',
      'stand-hp.stl,"Stand HP, Lipat",Foldable Phone Stand,,Compact desk holder,,gadget-elektronik,kantor-pendidikan,stand hp;meja,PLA;PETG,FUNCTIONAL,SINGLE_PART,M,true,50,150,false,SAF_OWNED,SAF_OWNED,,,,,,,photo1.jpg;photo2.jpg,false,',
      'kotak.3mf,Kotak Tutup,,kotak-tutup,Kotak berlubang rapi,,organizer-penyimpanan,,kotak;organizer,PLA,DECORATIVE,MULTI_PART,S,ya,60,120,true,COMMUNITY,CC_BY,Ana Maker,Hex Box,https://example.test/hex,4.0,2026-11-28,proof.png,box.png,true,Rounded corners',
    ].join('\r\n');

    const { rows, errors } = parseBulkImportCsv(csv);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      filename: 'stand-hp.stl',
      title: 'Stand HP, Lipat',
      titleEn: 'Foldable Phone Stand',
      slug: 'stand-hp-lipat',
      tags: ['stand hp', 'meja'],
      allowedMaterials: ['PLA', 'PETG'],
      designSource: 'SAF_OWNED',
      licenseType: 'SAF_OWNED',
      photoFilenames: ['photo1.jpg', 'photo2.jpg'],
    });
    expect(rows[1]).toMatchObject({
      slug: 'kotak-tutup',
      sizeClass: 'S',
      needsSupport: true,
      designSource: 'COMMUNITY',
      licenseType: 'CC_BY',
      creatorName: 'Ana Maker',
      retrievedAt: '2026-11-28',
      isModified: true,
    });
  });

  it('rejects mismatched design_source / license_type and invalid scale bounds', () => {
    const csv = [
      'filename,title,primary_category_slug,min_scale_pct,max_scale_pct,design_source,license_type',
      'a.stl,Valid Title,gadget-elektronik,120,100,SAF_OWNED,CC_BY',
    ].join('\n');

    const { rows, errors } = parseBulkImportCsv(csv);
    expect(rows).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.row).toBe(2);
  });
});

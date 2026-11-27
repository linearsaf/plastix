import { describe, expect, it } from 'vitest';
import { checkLicense, type LicenseRecord } from './license.ts';

const ccBy: LicenseRecord = {
  kind: 'CC_BY',
  creator: 'Ana Maker',
  originalTitle: 'Hex Planter',
  sourceUrl: 'https://www.printables.com/model/123-hex-planter',
  licenseVersion: '4.0',
  retrievedAt: '2026-11-20',
  proofKey: 'catalog/proof/hex-planter.png',
  modified: true,
};

describe('checkLicense (PRD §7)', () => {
  it('accepts Saf-owned designs without attribution', () => {
    expect(checkLicense({ kind: 'SAF_OWNED' })).toEqual({ ok: true, attribution: null });
  });

  it('builds structured attribution for CC BY, including the modified flag', () => {
    expect(checkLicense(ccBy)).toEqual({
      ok: true,
      attribution: {
        title: 'Hex Planter',
        creator: 'Ana Maker',
        sourceUrl: ccBy.sourceUrl,
        license: 'CC BY 4.0',
        modified: true,
      },
    });
  });

  it('accepts CC0 with full provenance but needs no attribution', () => {
    expect(checkLicense({ ...ccBy, kind: 'CC0', licenseVersion: '1.0' })).toEqual({
      ok: true,
      attribution: null,
    });
  });

  it('lists every missing provenance field for third-party models', () => {
    const r = checkLicense({ kind: 'CC_BY', creator: ' ', sourceUrl: 'ftp://x' });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.problems.sort()).toEqual(
        ['creator', 'licenseVersion', 'originalTitle', 'proofKey', 'retrievedAt', 'sourceUrl'].sort(),
      );
  });

  it('rejects a malformed retrieval date', () => {
    const r = checkLicense({ ...ccBy, retrievedAt: '20-11-2026' });
    expect(r).toEqual({ ok: false, problems: ['retrievedAt'] });
  });
});

/** Library licences allowed by PRD §7: the owner's designs, CC0, CC BY. Nothing else is stored. */
export type LicenseKind = 'SAF_OWNED' | 'CC0' | 'CC_BY';

export type LicenseRecord = {
  kind: LicenseKind;
  creator?: string;
  originalTitle?: string;
  sourceUrl?: string;
  licenseVersion?: string;
  /** `YYYY-MM-DD` */
  retrievedAt?: string;
  /** storage key of the source-page proof (screenshot/PDF) */
  proofKey?: string;
  /** remix of the original */
  modified?: boolean;
};

export type Attribution = {
  title: string;
  creator: string;
  sourceUrl: string;
  license: string;
  modified: boolean;
};

export type LicenseCheck = { ok: true; attribution: Attribution | null } | { ok: false; problems: string[] };

const filled = (v: string | undefined): v is string => typeof v === 'string' && v.trim().length > 0;

const isHttpUrl = (v: string | undefined) => {
  if (!filled(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

const isIsoDate = (v: string | undefined) =>
  filled(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Third-party models need full provenance before they can be published; CC BY also yields attribution. */
export function checkLicense(l: LicenseRecord): LicenseCheck {
  if (l.kind === 'SAF_OWNED') return { ok: true, attribution: null };

  const problems: string[] = [];
  if (!filled(l.creator)) problems.push('creator');
  if (!filled(l.originalTitle)) problems.push('originalTitle');
  if (!isHttpUrl(l.sourceUrl)) problems.push('sourceUrl');
  if (!filled(l.licenseVersion)) problems.push('licenseVersion');
  if (!isIsoDate(l.retrievedAt)) problems.push('retrievedAt');
  if (!filled(l.proofKey)) problems.push('proofKey');
  if (problems.length > 0) return { ok: false, problems };

  if (l.kind === 'CC0') return { ok: true, attribution: null };
  return {
    ok: true,
    attribution: {
      title: (l.originalTitle as string).trim(),
      creator: (l.creator as string).trim(),
      sourceUrl: l.sourceUrl as string,
      license: `CC BY ${(l.licenseVersion as string).trim()}`,
      modified: l.modified === true,
    },
  };
}

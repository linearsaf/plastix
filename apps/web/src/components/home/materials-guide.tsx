import { useFormatter, useTranslations } from 'next-intl';
import { Reveal } from '@/components/ui/reveal.tsx';
import { Link } from '@/i18n/navigation.ts';
import type { GuideMaterial, GuidePreset } from '@/lib/server/materials-guide.ts';

/** AMS holds at most 4 colour slots (PRD section 3, Saf 27 Nov 2026). */
const AMS_SLOTS = 4;

export interface MaterialsGuideProps {
  materials: readonly GuideMaterial[];
  presets: readonly GuidePreset[];
}

/**
 * Active materials with their AMS multi-colour support, plus the customer quality presets. Only
 * written facts: no per-material use text, no tolerances (those live on the policies page). Rows
 * and chips come from the database; an empty list drops its block, and with both empty the whole
 * section disappears.
 */
export function MaterialsGuide({ materials, presets }: MaterialsGuideProps) {
  const t = useTranslations('home.materials');
  const panel = useTranslations('home.panel');
  const format = useFormatter();
  if (materials.length === 0 && presets.length === 0) return null;

  const mm = (value: number) =>
    `${format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mm`;
  const nozzle = (value: number) =>
    `${format.number(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mm`;

  return (
    <section aria-labelledby="materials-title" className="min-w-0 py-10 lg:py-14">
      <Reveal>
        <h2
          id="materials-title"
          className="text-[22px] leading-tight font-semibold text-slate sm:text-[26px]"
        >
          {t('title')}
        </h2>
        <p className="mt-1 text-[14.5px] text-ink-soft">{t('lede')}</p>

        {materials.length > 0 ? (
          <div
            data-squircle={14}
            className="sq-tile mt-4 overflow-x-auto overscroll-x-contain border border-line bg-raised"
          >
            <table className="w-full min-w-[20rem] border-collapse text-left text-[14.5px]">
              <caption className="sr-only">{t('tableCaption')}</caption>
              <thead>
                <tr className="border-b border-line text-[12.5px] text-ink-soft">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {t('colMaterial')}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {t('colMulti')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {materials.map((m) => (
                  <tr key={m.code} className="border-b border-line last:border-b-0">
                    <th scope="row" className="px-4 py-3 font-mono font-semibold whitespace-nowrap text-ink">
                      {m.name}
                    </th>
                    <td className="px-4 py-3 text-ink">
                      {m.supportsMultiColor ? t('multi', { count: AMS_SLOTS }) : t('single')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {presets.length > 0 ? (
          <div className="mt-6">
            <h3 className="text-[16px] font-semibold text-ink">{t('presetsTitle')}</h3>
            <ul aria-label={t('presetsLabel')} className="mt-3 flex flex-wrap gap-2">
              {presets.map((p) => (
                <li
                  key={p.code}
                  data-squircle={8}
                  className="sq-badge inline-flex min-h-9 flex-wrap items-center gap-x-2 border border-line bg-raised px-3 py-1.5 text-[14px] text-ink"
                >
                  <span className="font-semibold">
                    {panel.has(`presets.${p.code}.label`) ? panel(`presets.${p.code}.label`) : p.name}
                  </span>
                  <span className="font-mono text-[13px]">{mm(p.layerHeightMm)}</span>
                  <span className="font-mono text-[13px] text-ink-soft">
                    {t('infill', { percent: `${format.number(p.infillPercent)} %` })}
                  </span>
                  {p.isDefault ? (
                    <span className="text-[12px] font-semibold text-ink-soft">({t('presetDefault')})</span>
                  ) : null}
                </li>
              ))}
            </ul>
            {presets[0] ? (
              <p className="mt-3 text-[13.5px] text-ink-soft">
                <span className="font-mono">
                  {t('nozzle', { size: nozzle(presets[0].nozzleDiameterMm) })}
                </span>
              </p>
            ) : null}
          </div>
        ) : null}

        <p className="mt-6 text-[14px] text-ink-soft">
          {t('policyNote')}{' '}
          <Link
            href="/kebijakan"
            className="font-semibold text-ink underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink"
          >
            {t('policyLink')}
          </Link>
        </p>
      </Reveal>
    </section>
  );
}

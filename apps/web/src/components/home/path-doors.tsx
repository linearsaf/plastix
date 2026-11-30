import { Library, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation.ts';

export interface PathDoorsProps {
  /** Opens the workbench's own file picker, the same one "Pilih file" opens. */
  onUpload: () => void;
}

const door =
  'sq-tile group flex min-h-11 min-w-0 items-center gap-2.5 border border-line bg-raised px-3.5 py-2.5 text-left text-[14.5px] leading-[1.25] font-semibold text-ink transition-[border-color,transform,box-shadow] duration-(--duration-fast) ease-out hover:-translate-y-0.5 hover:border-line-strong hover:shadow-card active:scale-[0.98] sm:min-h-[72px] sm:gap-3 sm:px-4 sm:text-[15.5px]';

const icon = 'size-5 shrink-0 text-ink-soft group-hover:text-ink';

/**
 * The two equal paths into the shop, right under the headline: bring a file, or browse the
 * library. Neither is Racing Red; the red call to action stays "Pilih file" in the panel.
 */
export function PathDoors({ onUpload }: PathDoorsProps) {
  const t = useTranslations('home.doors');

  return (
    <div className="mt-5 grid grid-cols-2 gap-2.5 lg:mt-6">
      <button type="button" data-squircle={14} className={door} onClick={onUpload}>
        <Upload aria-hidden="true" className={icon} />
        <span className="min-w-0">{t('upload')}</span>
      </button>
      <Link href="/library" data-squircle={14} className={door}>
        <Library aria-hidden="true" className={icon} />
        <span className="min-w-0">{t('library')}</span>
      </Link>
    </div>
  );
}

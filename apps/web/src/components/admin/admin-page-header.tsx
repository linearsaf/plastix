import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation.ts';

/** Back link, title and lede shared by the admin pages. */
export function AdminPageHeader({ back, title, lede }: { back: string; title: string; lede?: ReactNode }) {
  return (
    <header className="flex flex-col gap-1">
      <Link href="/admin" className="w-fit text-[13px] font-medium text-ink-soft hover:text-ink">
        {back}
      </Link>
      <h1 className="text-[clamp(26px,5vw,36px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-ink">
        {title}
      </h1>
      {lede && <p className="max-w-[44rem] text-[14.5px] text-ink-soft">{lede}</p>}
    </header>
  );
}

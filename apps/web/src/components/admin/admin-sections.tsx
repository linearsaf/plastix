import { can, type Permission } from '@plastix/auth/roles';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation.ts';
import type { StaticPathname } from '@/i18n/routing.ts';

const SECTIONS: ReadonlyArray<{ key: string; needs: Permission; href?: StaticPathname }> = [
  { key: 'orders', needs: { order: ['read'] }, href: '/admin/orders' },
  { key: 'production', needs: { production: ['read'] }, href: '/admin/production' },
  { key: 'review', needs: { review: ['read'] }, href: '/admin/reviews' },
  { key: 'catalog', needs: { catalog: ['read'] }, href: '/admin/catalog' },
  { key: 'printers', needs: { printer: ['write'] }, href: '/admin/printers' },
  { key: 'materials', needs: { stock: ['write'] }, href: '/admin/materials' },
  { key: 'pricing', needs: { pricing: ['read'] }, href: '/admin/pricing' },
  { key: 'reports', needs: { report: ['read'] }, href: '/admin/reports' },
];

/** The admin areas this role may open (PRD §9). */
export function AdminSections({ role }: { role: string }) {
  const t = useTranslations('admin');
  const visible = SECTIONS.filter((s) => can(role, s.needs));
  return (
    <ul
      data-squircle={14}
      className="sq-tile grid gap-px overflow-hidden border border-line bg-line sm:grid-cols-2"
    >
      {visible.map(({ key, href }) => (
        <li key={key} className="bg-raised">
          {href ? (
            <Link
              href={href}
              className="flex items-center justify-between gap-3 px-4 py-4 transition-colors hover:bg-glacier/15"
            >
              <span className="font-medium text-ink">{t(`sections.${key}` as never)}</span>
              <span className="font-mono text-[12px] font-semibold text-racing uppercase">{t('open')}</span>
            </Link>
          ) : (
            <div className="flex items-center justify-between gap-3 px-4 py-4">
              <span className="font-medium text-ink">{t(`sections.${key}` as never)}</span>
              <span className="font-mono text-[12px] text-ink-soft uppercase">{t('soon')}</span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

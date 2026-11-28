import { can, type Permission } from '@plastix/auth/roles';
import { useTranslations } from 'next-intl';

const SECTIONS: ReadonlyArray<{ key: string; needs: Permission }> = [
  { key: 'orders', needs: { order: ['read'] } },
  { key: 'production', needs: { production: ['read'] } },
  { key: 'review', needs: { review: ['read'] } },
  { key: 'catalog', needs: { catalog: ['read'] } },
  { key: 'pricing', needs: { pricing: ['read'] } },
  { key: 'reports', needs: { report: ['read'] } },
];

/** The admin areas this role may open (PRD §9); each one lands in M9. */
export function AdminSections({ role }: { role: string }) {
  const t = useTranslations('admin');
  const visible = SECTIONS.filter((s) => can(role, s.needs));
  return (
    <ul
      data-squircle={14}
      className="sq-tile grid gap-px overflow-hidden border border-line bg-line sm:grid-cols-2"
    >
      {visible.map(({ key }) => (
        <li key={key} className="flex items-center justify-between gap-3 bg-raised px-4 py-4">
          <span className="font-medium text-ink">{t(`sections.${key}` as never)}</span>
          <span className="font-mono text-[12px] text-ink-soft uppercase">{t('soon')}</span>
        </li>
      ))}
    </ul>
  );
}

import { getTranslations } from 'next-intl/server';
import { ConfirmDeletion } from '@/components/account/confirm-deletion.tsx';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) =>
  privatePageMetadata(params, 'account.confirm.title');

/** Public on purpose: the emailed token is the proof, the link may open in another browser. */
export default async function ConfirmAccountDeletionPage({ params, searchParams }: PageProps) {
  await pageLocale(params);
  const t = await getTranslations('account.confirm');
  const token = one((await searchParams).token) ?? '';
  return (
    <main id="main" className="mx-auto flex w-full max-w-[36rem] flex-col gap-6 px-5 pt-10 pb-20 sm:pt-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-[clamp(28px,5vw,36px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-ink">
          {t('title')}
        </h1>
        <p className="text-ink-soft">{token ? t('lede') : t('noToken')}</p>
      </header>
      {token && <ConfirmDeletion token={token} />}
    </main>
  );
}

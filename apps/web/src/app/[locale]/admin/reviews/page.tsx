import { can } from '@taktils/auth/roles';
import { getTranslations } from 'next-intl/server';
import { ReviewBoard } from '@/components/admin/review-board.tsx';
import { Link } from '@/i18n/navigation.ts';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import { one, type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { serialize } from '@/lib/serialize.ts';
import { listExpiredReviews, listReviews } from '@/lib/server/admin/admin-reviews.ts';

export const dynamic = 'force-dynamic';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'adminReviews.title');

export default async function AdminReviewsPage({ params, searchParams }: PageProps) {
  await pageLocale(params);
  const session = await requireSession('/admin/reviews', { staff: true, permission: { review: ['read'] } });
  const t = await getTranslations('adminReviews');
  const tab = one((await searchParams).tab) === 'expired' ? 'expired' : 'pending';
  const db = getDb();
  const [reviews, expired] = await Promise.all([listReviews(db), listExpiredReviews(db)]);

  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-[72rem] flex-col gap-6 px-4 pt-6 pb-24 sm:px-10 sm:pt-10"
    >
      <header className="flex flex-col gap-1">
        <Link href="/admin" className="w-fit text-[13px] font-medium text-ink-soft hover:text-ink">
          {t('back')}
        </Link>
        <h1 className="text-[clamp(26px,5vw,36px)] leading-[1.05] font-extrabold font-stretch-[112%] tracking-[-0.02em] text-ink">
          {t('title')}
        </h1>
        <p className="max-w-[44rem] text-[14.5px] text-ink-soft">{t('lede')}</p>
      </header>
      <ReviewBoard
        reviews={serialize(reviews)}
        expired={serialize(expired)}
        tab={tab}
        canDecide={can(session.user.role, { review: ['decide'] })}
      />
    </main>
  );
}

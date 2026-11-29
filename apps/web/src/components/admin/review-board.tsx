'use client';

import { AlertTriangle, Check, FileBox, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button, buttonClassName } from '@/components/ui/button.tsx';
import { useRouter } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { formatIdr } from '@/lib/library-format.ts';
import type { Serialized } from '@/lib/serialize.ts';
import type { ReviewList } from '@/lib/server/admin/admin-reviews.ts';
import {
  DurationFields,
  NumberField,
  postAdmin,
  readDuration,
  readNumber,
  TextAreaField,
} from './admin-fields.tsx';
import { AdminSheet } from './admin-sheet.tsx';

type Reviews = Serialized<ReviewList>;
type Pending = Reviews['pending'][number];

export interface ReviewBoardProps {
  reviews: Reviews;
  canDecide: boolean;
}

function PendingCard({
  review,
  canDecide,
  onDecide,
}: {
  review: Pending;
  canDecide: boolean;
  onDecide: (review: Pending, action: 'approve' | 'reject') => void;
}) {
  const t = useTranslations('adminReviews');
  const format = useFormatter();
  const mm = (n: number) => format.number(n, { maximumFractionDigits: 1 });
  return (
    <li data-squircle={14} className="sq-tile flex flex-col gap-4 border border-line bg-raised p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="truncate font-mono text-[15px] font-semibold text-ink">{review.fileName}</p>
          <p className="text-[13px] text-ink-soft">
            {review.customer ? `${review.customer.name} · ${review.customer.email}` : t('anonymous')}
          </p>
        </div>
        <p className="font-mono text-[12.5px] text-ink-soft">
          {review.requestedAt
            ? t('requestedAt', {
                date: format.dateTime(new Date(review.requestedAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Asia/Jakarta',
                }),
              })
            : ''}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13.5px] sm:grid-cols-4">
        {[
          [
            t('material'),
            `${review.materialCode} · ⌀${format.number(review.nozzleMm, { minimumFractionDigits: 1 })}`,
          ],
          [t('dims'), review.dimsMm ? `${review.dimsMm.map(mm).join(' × ')} mm` : '—'],
          [t('volume'), review.volumeCm3 !== null ? `${mm(review.volumeCm3)} cm³` : '—'],
          [
            t('quantity'),
            `×${review.quantity}${review.requests > 1 ? ` · ${t('carts', { count: review.requests })}` : ''}`,
          ],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-[12px] font-semibold text-ink-soft">{label}</dt>
            <dd className="font-mono text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      {review.issues.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label={t('issues')}>
          {review.issues.map((issue) => (
            <li key={issue.code} className="flex items-start gap-2 text-[13.5px] text-ink">
              <AlertTriangle
                className={cx(
                  'mt-0.5 size-4 shrink-0',
                  issue.status === 'WARN' ? 'text-ink-soft' : 'text-fail',
                )}
                aria-hidden="true"
              />
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {review.fileAvailable ? (
          <a
            href={`/api/admin/reviews/${review.assessmentId}/model`}
            data-squircle={12}
            className={buttonClassName('secondary', { className: 'h-11' })}
          >
            <FileBox aria-hidden="true" />
            {t('download')}
          </a>
        ) : (
          <span className="self-center text-[13px] text-ink-soft">{t('fileGone')}</span>
        )}
        {canDecide && (
          <>
            <Button variant="primary" className="h-11" onClick={() => onDecide(review, 'approve')}>
              <Check aria-hidden="true" />
              {t('approve')}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => onDecide(review, 'reject')}>
              <X aria-hidden="true" />
              {t('reject')}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

export function ReviewBoard({ reviews, canDecide }: ReviewBoardProps) {
  const t = useTranslations('adminReviews');
  const format = useFormatter();
  const router = useRouter();
  const [active, setActive] = useState<{ review: Pending; action: 'approve' | 'reject' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errorText = (reason: string) =>
    t.has(`errors.${reason}`) ? t(`errors.${reason}` as never) : t('errors.generic');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active) return;
    const form = new FormData(event.currentTarget);
    const notes = String(form.get('notes') ?? '').trim();
    const body =
      active.action === 'approve'
        ? {
            unitPriceIdr: readNumber(form, 'price') ?? 0,
            weightG: readNumber(form, 'weight') ?? 0,
            timeSeconds: readDuration(form, 'time') ?? 0,
            ...(notes ? { notes } : {}),
          }
        : { reason: String(form.get('reason') ?? '') };
    setBusy(true);
    setError(null);
    const res = await postAdmin(`/api/admin/reviews/${active.review.assessmentId}/${active.action}`, body);
    setBusy(false);
    if (!res.ok) {
      setError(errorText(res.reason));
      return;
    }
    setActive(null);
    router.refresh();
  }

  return (
    <>
      <section aria-labelledby="pending-title" className="flex flex-col gap-3">
        <h2 id="pending-title" className="text-[17px] font-extrabold font-stretch-[110%] text-ink">
          {t('pendingTitle', { count: reviews.pending.length })}
        </h2>
        {reviews.pending.length === 0 ? (
          <p
            data-squircle={14}
            className="sq-tile border border-dashed border-line-strong bg-raised px-4 py-10 text-center text-ink-soft"
          >
            {t('empty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {reviews.pending.map((review) => (
              <PendingCard
                key={review.assessmentId}
                review={review}
                canDecide={canDecide}
                onDecide={(r, action) => {
                  setError(null);
                  setActive({ review: r, action });
                }}
              />
            ))}
          </ul>
        )}
      </section>

      {reviews.recent.length > 0 && (
        <section aria-labelledby="recent-title" className="flex flex-col gap-3">
          <h2 id="recent-title" className="text-[17px] font-extrabold font-stretch-[110%] text-ink">
            {t('recentTitle')}
          </h2>
          <ul
            data-squircle={14}
            className="sq-tile flex flex-col divide-y divide-line overflow-hidden border border-line bg-raised"
          >
            {reviews.recent.map((r) => (
              <li
                key={r.assessmentId}
                className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3 text-[13.5px] sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)_10rem]"
              >
                <span className="truncate font-mono text-ink">{r.fileName}</span>
                <span className={cx('font-semibold', r.status === 'REJECT' ? 'text-fail' : 'text-ok-ink')}>
                  {r.status === 'REJECT' ? t('rejected') : t('approved')}
                </span>
                <span className="col-span-2 truncate text-ink-soft sm:col-span-1">
                  {r.status === 'REJECT'
                    ? r.rejectionReason
                    : r.overridePriceIdr !== null
                      ? t('pricePerUnit', { price: formatIdr(r.overridePriceIdr) })
                      : '—'}
                </span>
                <span className="col-span-2 font-mono text-[12px] text-ink-soft sm:col-span-1 sm:text-right">
                  {r.reviewedAt
                    ? format.dateTime(new Date(r.reviewedAt), {
                        dateStyle: 'medium',
                        timeZone: 'Asia/Jakarta',
                      })
                    : ''}
                  {r.reviewerName ? ` · ${r.reviewerName}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AdminSheet
        open={active !== null}
        title={active ? t(`sheet.${active.action}.title`) : ''}
        subtitle={active?.review.fileName ?? ''}
        onClose={() => setActive(null)}
      >
        {active && (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {active.action === 'approve' ? (
              <>
                <p className="text-[14px] text-ink-soft">{t('sheet.approve.hint')}</p>
                <NumberField
                  id="price"
                  name="price"
                  label={t('sheet.approve.price')}
                  unit="Rp"
                  required
                  autoFocus
                />
                <NumberField
                  id="weight"
                  name="weight"
                  label={t('sheet.approve.weight')}
                  unit="g"
                  decimal
                  required
                />
                <DurationFields idPrefix="time" legend={t('sheet.approve.time')} required />
                <TextAreaField id="notes" name="notes" label={t('sheet.approve.notes')} maxLength={1000} />
              </>
            ) : (
              <>
                <p className="text-[14px] text-ink-soft">{t('sheet.reject.hint')}</p>
                <TextAreaField
                  id="reason"
                  name="reason"
                  label={t('sheet.reject.reason')}
                  required
                  maxLength={500}
                  autoFocus
                />
              </>
            )}
            {error && (
              <p role="alert" className="text-[14px] font-medium text-fail">
                {error}
              </p>
            )}
            <Button variant="primary" size="lg" type="submit" loading={busy} className="w-full">
              {t(`sheet.${active.action}.confirm`)}
            </Button>
          </form>
        )}
      </AdminSheet>
    </>
  );
}

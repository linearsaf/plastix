'use client';

import { Download, FileBox, Play, RefreshCw } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button, buttonClassName } from '@/components/ui/button.tsx';
import { Link, useRouter } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { splitDuration } from '@/lib/library-format.ts';
import type { Serialized } from '@/lib/serialize.ts';
import type { ProductionQueue } from '@/lib/server/admin/admin-production.ts';
import {
  DurationFields,
  NumberField,
  postAdmin,
  readDuration,
  readNumber,
  TextAreaField,
} from './admin-fields.tsx';
import { AdminSheet } from './admin-sheet.tsx';

type Queue = Serialized<ProductionQueue>;
type Job = Queue['printing'][number];
type Action = 'start' | 'complete' | 'fail';

export interface ProductionBoardProps {
  queue: Queue;
  canUpdate: boolean;
}

function Swatches({ job }: { job: Job }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {job.slots.map((s) => (
        <li
          key={s.slot}
          data-squircle={8}
          className="sq-badge inline-flex h-7 items-center gap-1.5 border border-line bg-paper pr-2 pl-1"
        >
          <span
            data-squircle={7}
            className="sq-swatch size-5 border border-ink/10"
            style={{ backgroundColor: s.colorHex ?? undefined }}
            aria-hidden="true"
          />
          <span className="font-mono text-[11.5px] text-ink">
            {job.slots.length > 1 ? `${s.slot} · ` : ''}
            {s.colorName}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Grams and h/min labels shared by the cards and the sheets. */
function useMeasures() {
  const t = useTranslations('adminProduction');
  const format = useFormatter();
  return {
    grams: (g: number) => `${format.number(g, { maximumFractionDigits: 1 })} g`,
    duration: (seconds: number) => {
      const d = splitDuration(seconds);
      return t('duration', { hours: d.hours, minutes: d.minutes });
    },
  };
}

/**
 * Retention deleted this job's G-code: say so and re-slice the same combination from the original
 * model. Queued once, then polled (same pattern as the cart's "Hitung ulang").
 */
function ResliceControl({ job, canUpdate }: { job: Job; canUpdate: boolean }) {
  const t = useTranslations('adminProduction');
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'running' | 'failed'>('idle');
  const base = `/api/admin/production/${job.jobId}/reslice`;

  async function reslice() {
    setState('running');
    try {
      const start = await fetch(base, { method: 'POST' });
      const { sliceJobId } = (await start.json().catch(() => ({}))) as { sliceJobId?: string };
      if (!start.ok || !sliceJobId) return setState('failed');
      for (let i = 0; i < 90; i += 1) {
        await new Promise((r) => setTimeout(r, 2000));
        const res = await fetch(`${base}?sliceJobId=${encodeURIComponent(sliceJobId)}`);
        if (!res.ok) return setState('failed');
        const data = (await res.json()) as { state: 'pending' | 'done' };
        if (data.state === 'done') {
          setState('idle');
          router.refresh();
          return;
        }
      }
      setState('failed');
    } catch {
      setState('failed');
    }
  }

  const noModel = !job.hasModel;
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-[13px] text-ink-soft">{t('gcodePurged')}</p>
      {canUpdate && (
        <>
          <Button
            variant="secondary"
            className="h-11"
            loading={state === 'running'}
            disabled={noModel}
            aria-describedby={noModel ? `${job.jobId}-no-model` : undefined}
            onClick={() => void reslice()}
          >
            <RefreshCw aria-hidden="true" />
            {t('reslice')}
          </Button>
          {noModel && (
            <p id={`${job.jobId}-no-model`} className="text-[12.5px] text-ink-soft">
              {t('resliceNoModel')}
            </p>
          )}
          <span role="status" className="text-[12.5px] text-ink-soft">
            {state === 'running' ? t('resliceRunning') : state === 'failed' ? t('resliceFailed') : ''}
          </span>
        </>
      )}
    </div>
  );
}

function JobCard({
  job,
  canUpdate,
  onOpen,
}: {
  job: Job;
  canUpdate: boolean;
  onOpen: (job: Job, action: Action) => void;
}) {
  const t = useTranslations('adminProduction');
  const format = useFormatter();
  const { grams, duration } = useMeasures();
  const printing = job.status === 'PRINTING';
  const fileBase = `/api/admin/production/${job.jobId}/files`;
  return (
    <li
      data-squircle={14}
      className={cx(
        'sq-tile flex flex-col gap-3 border bg-raised p-4',
        printing ? 'border-glacier-deep shadow-pop' : 'border-line',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] leading-5 font-bold text-ink">{job.itemTitle}</p>
          <Link
            href={{ pathname: '/admin/orders/[orderNumber]', params: { orderNumber: job.orderNumber } }}
            className="font-mono text-[12.5px] text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
          >
            {job.orderNumber}
          </Link>
        </div>
        <span className="shrink-0 font-mono text-[12px] text-ink-soft">
          {job.attemptNumber > 1
            ? t('attempt', { n: job.attemptNumber })
            : t('due', {
                date: format.dateTime(new Date(job.priorityDueAt), {
                  dateStyle: 'medium',
                  timeZone: 'Asia/Jakarta',
                }),
              })}
        </span>
      </div>

      <p className="font-mono text-[13px] text-ink">
        ×{job.quantity} · {job.materialCode} · {job.presetName ?? t('manualPreset')} · ⌀
        {format.number(job.nozzleMm, { minimumFractionDigits: 1 })}
      </p>
      <Swatches job={job} />
      <p className="flex flex-wrap gap-x-3 font-mono text-[12.5px] text-ink-soft">
        <span className="whitespace-nowrap">
          {t('estimate', { weight: grams(job.estWeightG), time: duration(job.estTimeSeconds) })}
        </span>
        {job.reslicedOnPc && job.pcEstWeightG !== null && job.pcEstTimeSeconds !== null && (
          <span className="whitespace-nowrap">
            {t('pcEstimate', { weight: grams(job.pcEstWeightG), time: duration(job.pcEstTimeSeconds) })}
          </span>
        )}
      </p>
      {job.notes && <p className="text-[13px] text-ink-soft">{job.notes}</p>}

      {job.gcodePurged && <ResliceControl job={job} canUpdate={canUpdate} />}

      <div className="flex flex-wrap gap-2">
        {job.gcodeParts.map((part) => (
          <a
            key={part}
            href={`${fileBase}/gcode?part=${part}`}
            data-squircle={12}
            className={buttonClassName('secondary', { className: 'h-11' })}
          >
            <Download aria-hidden="true" />
            {job.gcodeParts.length > 1 ? t('downloadPlate', { n: part + 1 }) : t('downloadGcode')}
          </a>
        ))}
        {job.hasModel && (
          <a
            href={`${fileBase}/model`}
            data-squircle={12}
            className={buttonClassName('secondary', { className: 'h-11' })}
          >
            <FileBox aria-hidden="true" />
            {t('downloadModel')}
          </a>
        )}
        {job.gcodeParts.length === 0 && !job.hasModel && !job.gcodePurged && (
          <span className="text-[13px] text-ink-soft">{t('noFiles')}</span>
        )}
      </div>

      {canUpdate && (
        <div className="flex gap-2 border-t border-line pt-3">
          {printing ? (
            <>
              <Button variant="primary" className="h-12 flex-1" onClick={() => onOpen(job, 'complete')}>
                {t('complete')}
              </Button>
              <Button variant="secondary" className="h-12" onClick={() => onOpen(job, 'fail')}>
                {t('fail')}
              </Button>
            </>
          ) : (
            <Button variant="primary" className="h-12 flex-1" onClick={() => onOpen(job, 'start')}>
              <Play aria-hidden="true" />
              {t('start')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

export function ProductionBoard({ queue, canUpdate }: ProductionBoardProps) {
  const t = useTranslations('adminProduction');
  const router = useRouter();
  const [active, setActive] = useState<{ job: Job; action: Action } | null>(null);
  const [resliced, setResliced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const format = useFormatter();
  const { grams, duration } = useMeasures();
  const errorText = (reason: string) =>
    t.has(`errors.${reason}`) ? t(`errors.${reason}` as never) : t('errors.generic');

  function open(job: Job, action: Action) {
    setError(null);
    setResliced(false);
    setActive({ job, action });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active) return;
    const form = new FormData(event.currentTarget);
    const notes = String(form.get('notes') ?? '').trim();
    let body: Record<string, unknown>;
    if (active.action === 'start') {
      body = {
        reslicedOnPc: resliced,
        ...(resliced
          ? { pcEstWeightG: readNumber(form, 'pcWeight'), pcEstTimeSeconds: readDuration(form, 'pcTime') }
          : {}),
        ...(notes ? { notes } : {}),
      };
    } else if (active.action === 'complete') {
      body = {
        actualWeightG: readNumber(form, 'weight') ?? 0,
        actualTimeSeconds: readDuration(form, 'time') ?? 0,
        ...(notes ? { notes } : {}),
      };
    } else {
      const time = readDuration(form, 'time');
      body = {
        reason: String(form.get('reason') ?? ''),
        wastedWeightG: readNumber(form, 'wasted') ?? 0,
        ...(time ? { actualTimeSeconds: time } : {}),
      };
    }
    setBusy(true);
    setError(null);
    const res = await postAdmin(`/api/admin/production/${active.job.jobId}/${active.action}`, body);
    setBusy(false);
    if (!res.ok) {
      setError(errorText(res.reason));
      return;
    }
    setActive(null);
    router.refresh();
  }

  const empty = queue.printing.length === 0 && queue.groups.length === 0;

  return (
    <>
      {empty && (
        <p
          data-squircle={14}
          className="sq-tile border border-dashed border-line-strong bg-raised px-4 py-10 text-center text-ink-soft"
        >
          {t('empty')}
        </p>
      )}

      {queue.printing.length > 0 && (
        <section aria-labelledby="printing-title" className="flex flex-col gap-3">
          <h2 id="printing-title" className="text-[17px] font-extrabold font-stretch-[110%] text-ink">
            {t('printingTitle', { count: queue.printing.length })}
          </h2>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {queue.printing.map((job) => (
              <JobCard key={job.jobId} job={job} canUpdate={canUpdate} onOpen={open} />
            ))}
          </ul>
        </section>
      )}

      {queue.groups.map((group) => {
        const first = group.jobs[0];
        const titleId = `group-${group.key.replace(/[^a-z0-9]/gi, '')}`;
        return (
          <section key={group.key} aria-labelledby={titleId} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h2 id={titleId} className="text-[17px] font-extrabold font-stretch-[110%] text-ink">
                {t('groupTitle', {
                  material: group.materialCode,
                  nozzle: format.number(group.nozzleMm, { minimumFractionDigits: 1 }),
                })}
              </h2>
              {first && <Swatches job={first} />}
              <span className="font-mono text-[12.5px] text-ink-soft">
                {t('jobs', { count: group.jobs.length })}
              </span>
            </div>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {group.jobs.map((job) => (
                <JobCard key={job.jobId} job={job} canUpdate={canUpdate} onOpen={open} />
              ))}
            </ul>
          </section>
        );
      })}

      <AdminSheet
        open={active !== null}
        title={active ? t(`sheet.${active.action}.title`) : ''}
        subtitle={active ? `${active.job.orderNumber} · ${active.job.itemTitle}` : ''}
        onClose={() => setActive(null)}
      >
        {active && (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {active.action === 'start' && (
              <>
                <p className="text-[14px] text-ink-soft">{t('sheet.start.hint')}</p>
                <div className="flex items-start gap-3">
                  <input
                    id="resliced"
                    type="checkbox"
                    checked={resliced}
                    onChange={(e) => setResliced(e.currentTarget.checked)}
                    className="mt-0.5 size-5 shrink-0 accent-ink"
                  />
                  <label htmlFor="resliced" className="text-[14.5px] text-ink">
                    {t('sheet.start.resliced')}
                  </label>
                </div>
                {resliced && (
                  <>
                    <NumberField
                      id="pcWeight"
                      name="pcWeight"
                      label={t('sheet.start.pcWeight')}
                      unit="g"
                      decimal
                      required
                    />
                    <DurationFields idPrefix="pcTime" legend={t('sheet.start.pcTime')} required />
                  </>
                )}
                <TextAreaField id="notes" name="notes" label={t('sheet.notes')} maxLength={1000} />
              </>
            )}
            {active.action === 'complete' && (
              <>
                <p className="text-[14px] text-ink-soft">
                  {t('sheet.complete.hint', {
                    weight: grams(active.job.estWeightG),
                    time: duration(active.job.estTimeSeconds),
                  })}
                </p>
                <NumberField
                  id="weight"
                  name="weight"
                  label={t('sheet.complete.weight')}
                  unit="g"
                  decimal
                  required
                  autoFocus
                />
                <DurationFields idPrefix="time" legend={t('sheet.complete.time')} required />
                <TextAreaField id="notes" name="notes" label={t('sheet.notes')} maxLength={1000} />
              </>
            )}
            {active.action === 'fail' && (
              <>
                <p className="text-[14px] text-ink-soft">{t('sheet.fail.hint')}</p>
                <TextAreaField
                  id="reason"
                  name="reason"
                  label={t('sheet.fail.reason')}
                  required
                  maxLength={500}
                  autoFocus
                />
                <NumberField id="wasted" name="wasted" label={t('sheet.fail.wasted')} unit="g" decimal />
                <DurationFields idPrefix="time" legend={t('sheet.fail.time')} />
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

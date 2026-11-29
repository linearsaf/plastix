'use client';

import { useTranslations } from 'next-intl';
import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cx } from '@/lib/cx.ts';
import { focusRing } from '../ui/tone.ts';

const inputClass = cx(
  'sq-control h-12 w-full border border-line bg-raised px-3 text-base text-ink placeholder:text-ink-soft',
  'transition-[border-color] duration-(--duration-fast) ease-out hover:border-glacier-deep user-invalid:border-fail',
  focusRing.paper,
);

/** A labelled number for grams or rupiah, mono and right-aligned, with the unit inside the field. */
export function NumberField({
  id,
  label,
  unit,
  hint,
  decimal = false,
  ...input
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> & {
  id: string;
  name: string;
  label: string;
  unit: string;
  hint?: string;
  /** Allow a decimal comma or point (grams); integers otherwise. */
  decimal?: boolean;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode={decimal ? 'decimal' : 'numeric'}
          pattern={decimal ? '[0-9]+([.,][0-9]+)?' : '[0-9]+'}
          autoComplete="off"
          enterKeyHint="next"
          data-squircle={12}
          aria-describedby={hintId}
          {...input}
          // Room for the unit, whatever its length ("g", "Rp", "pesanan").
          style={{ paddingRight: `calc(${unit.length}ch + 1.5rem)` }}
          className={cx(inputClass, 'text-right font-mono')}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-[13px] text-ink-soft">
          {unit}
        </span>
      </div>
      {hint && (
        <p id={hintId} className="text-[13px] text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Print time as hours + minutes, the way Bambu Studio and the P1S screen show it. */
export function DurationFields({
  idPrefix,
  legend,
  required,
  defaultSeconds,
}: {
  idPrefix: string;
  legend: string;
  required?: boolean;
  /** Pre-fills hours and minutes (a reviewer's earlier estimate). */
  defaultSeconds?: number | null;
}) {
  const t = useTranslations('adminShared');
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[14px] font-medium text-ink">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        {(['hours', 'minutes'] as const).map((part) => (
          <div key={part} className="relative">
            <label htmlFor={`${idPrefix}-${part}`} className="sr-only">
              {t(part)}
            </label>
            <input
              id={`${idPrefix}-${part}`}
              name={`${idPrefix}-${part}`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]+"
              autoComplete="off"
              enterKeyHint="next"
              required={required}
              defaultValue={
                defaultSeconds
                  ? String(
                      part === 'hours'
                        ? Math.floor(defaultSeconds / 3600)
                        : Math.round((defaultSeconds % 3600) / 60),
                    )
                  : undefined
              }
              data-squircle={12}
              className={cx(inputClass, 'pr-14 text-right font-mono')}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-[13px] text-ink-soft">
              {t(`${part}Unit`)}
            </span>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

export function TextAreaField({
  id,
  label,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & { id: string; name: string; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] font-medium text-ink">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        data-squircle={12}
        {...rest}
        className={cx(inputClass, 'h-auto min-h-24 py-2.5 leading-[1.5]')}
      />
    </div>
  );
}

/** Reads a grams/rupiah field; accepts "12,5" from an Indonesian keyboard. */
export function readNumber(form: FormData, name: string): number | undefined {
  const raw = String(form.get(name) ?? '')
    .trim()
    .replace(',', '.');
  if (raw === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/** Hours + minutes → seconds; undefined when both are empty. */
export function readDuration(form: FormData, idPrefix: string): number | undefined {
  const h = readNumber(form, `${idPrefix}-hours`);
  const m = readNumber(form, `${idPrefix}-minutes`);
  if (h === undefined && m === undefined) return undefined;
  return Math.round(((h ?? 0) * 60 + (m ?? 0)) * 60);
}

/** POST JSON to an admin route; returns the error reason code on failure. */
export async function postAdmin(
  url: string,
  body: unknown,
  method: 'POST' | 'PATCH' = 'POST',
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => null)) as { reason?: string } | null;
    return { ok: false, reason: data?.reason ?? `http_${res.status}` };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

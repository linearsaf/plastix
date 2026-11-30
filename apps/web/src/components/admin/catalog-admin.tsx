'use client';

import { ArrowLeft, Camera, CheckCircle2, ExternalLink, RefreshCw, UploadCloud } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Link } from '@/i18n/navigation.ts';
import { cx } from '@/lib/cx.ts';
import { catalogMediaUrl } from '@/lib/library-format.ts';
import type { AdminCatalogItemSummary } from '@/lib/server/admin-catalog.ts';
import type { CategoryNode } from '@/lib/server/library.ts';

interface SearchMissRow {
  id: string;
  normalizedQuery: string;
  hitCount: number;
  lastSearchedAt: string;
}

export interface CatalogAdminProps {
  initialItems: AdminCatalogItemSummary[];
  categories: CategoryNode[];
  initialMisses: SearchMissRow[];
}

type Tab = 'items' | 'create' | 'bulk' | 'misses';

const STATUS_BADGE: Record<AdminCatalogItemSummary['status'], string> = {
  DRAFT: 'border-line bg-paper text-ink-soft',
  REVIEW: 'border-glacier-border bg-glacier/30 text-ink',
  PUBLISHED: 'border-ok/30 bg-ok/12 text-ok',
  ARCHIVED: 'border-fail/30 bg-fail/10 text-fail',
};

export function CatalogAdmin({ initialItems, categories, initialMisses }: CatalogAdminProps) {
  const t = useTranslations('adminCatalog');
  const format = useFormatter();
  const [tab, setTab] = useState<Tab>('items');
  const [items, setItems] = useState(initialItems);
  const [misses] = useState(initialMisses);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renderingId, setRenderingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const flatCategories = categories.flatMap((root) => [
    { id: root.id, label: root.name },
    ...root.children.map((child) => ({ id: child.id, label: `${root.name} / ${child.name}` })),
  ]);

  async function refreshItems() {
    const res = await fetch('/api/admin/catalog');
    if (res.ok) {
      const data = (await res.json()) as { items: AdminCatalogItemSummary[] };
      setItems(data.items);
    }
  }

  async function patchItem(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/catalog/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { problems?: string[]; reason?: string } | null;
        setFeedback({
          kind: 'err',
          text: data?.problems?.length ? `${data.reason}: ${data.problems.join(', ')}` : `HTTP ${res.status}`,
        });
        return;
      }
      await refreshItems();
      setFeedback({ kind: 'ok', text: 'Perubahan tersimpan.' });
    } finally {
      setBusyId(null);
    }
  }

  async function queuePreslice(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/catalog/${id}/preslice`, { method: 'POST' });
      const data = (await res.json().catch(() => null)) as { queued?: number } | null;
      if (res.ok) {
        setFeedback({ kind: 'ok', text: `Antrean pre-slice dikirim (${data?.queued ?? 0} job).` });
      } else {
        setFeedback({ kind: 'err', text: `Gagal pre-slice (HTTP ${res.status}).` });
      }
    } finally {
      setBusyId(null);
    }
  }

  /** Draws the preview mesh in the item's first filament colour, in this browser, and uploads the PNG. */
  async function createRender(item: AdminCatalogItemSummary) {
    if (!item.previewStorageKey || !item.renderFilament) return;
    setRenderingId(item.id);
    setFeedback(null);
    try {
      const [{ loadCatalogPreview }, { renderCatalogSnapshot }, { toDemoFilament }, { disposeModel }] =
        await Promise.all([
          import('@/lib/load-catalog-preview.ts'),
          import('@/lib/render-catalog-snapshot.ts'),
          import('@/lib/catalog-filament.ts'),
          import('@/lib/dispose-model.ts'),
        ]);
      const model = await loadCatalogPreview(catalogMediaUrl(item.previewStorageKey));
      try {
        const png = await renderCatalogSnapshot(model, toDemoFilament(item.renderFilament), {
          width: 1600,
          height: 1200,
        });
        const res = await fetch(`/api/admin/catalog/${item.id}/renders`, {
          method: 'POST',
          headers: { 'Content-Type': 'image/png' },
          body: png,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } finally {
        disposeModel(model);
      }
      await refreshItems();
      setFeedback({ kind: 'ok', text: t('actions.renderDone') });
    } catch {
      setFeedback({ kind: 'err', text: t('actions.renderFailed') });
    } finally {
      setRenderingId(null);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const formEl = event.currentTarget;
    try {
      const formData = new FormData(formEl);
      const res = await fetch('/api/admin/catalog', { method: 'POST', body: formData });
      const data = (await res.json().catch(() => null)) as { slug?: string; message?: string } | null;
      if (!res.ok) {
        setFeedback({ kind: 'err', text: data?.message ?? `HTTP ${res.status}` });
        return;
      }
      await refreshItems();
      setTab('items');
      formEl.reset();
      setFeedback({ kind: 'ok', text: `Draf "${data?.slug}" tersimpan & diantrekan untuk pre-slice.` });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBulk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const formEl = event.currentTarget;
    try {
      const formData = new FormData(formEl);
      const res = await fetch('/api/admin/catalog/bulk-import', { method: 'POST', body: formData });
      const data = (await res.json().catch(() => null)) as {
        created?: unknown[];
        errors?: Array<{ row: number; message: string }>;
        message?: string;
      } | null;
      if (!res.ok) {
        setFeedback({ kind: 'err', text: data?.message ?? `HTTP ${res.status}` });
        return;
      }
      await refreshItems();
      const summary = t('bulk.result', {
        created: data?.created?.length ?? 0,
        errors: data?.errors?.length ?? 0,
      });
      const detail = data?.errors?.length
        ? ` — ${data.errors.map((e) => `#${e.row}: ${e.message}`).join(' | ')}`
        : '';
      setFeedback({ kind: data?.errors?.length ? 'err' : 'ok', text: `${summary}${detail}` });
      if ((data?.created?.length ?? 0) > 0 && (data?.errors?.length ?? 0) === 0) {
        formEl.reset();
        setTab('items');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <Link
            href="/admin"
            className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-ink-soft hover:text-ink"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {t('backAdmin')}
          </Link>
          <h1 className="display text-[30px] leading-none text-ink">{t('title')}</h1>
          <p className="text-[14.5px] text-ink-soft">{t('lede')}</p>
        </div>

        <div
          role="tablist"
          data-squircle={16}
          className="sq-group inline-flex flex-wrap gap-1 border border-line bg-paper p-1"
        >
          {(['items', 'create', 'bulk', 'misses'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              data-squircle={12}
              onClick={() => setTab(key)}
              className={cx(
                'sq-control h-9 cursor-pointer px-3.5 text-[13px] font-semibold transition-colors',
                tab === key ? 'bg-raised text-ink shadow-sm' : 'text-ink-soft hover:text-ink',
              )}
            >
              {t(`tabs.${key}`)}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          data-squircle={12}
          className={cx(
            'sq-control border px-4 py-3 text-[13.5px]',
            feedback.kind === 'ok' ? 'border-ok/30 bg-ok/10 text-ink' : 'border-fail/30 bg-fail/10 text-fail',
          )}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'items' && (
        <div data-squircle={14} className="sq-tile overflow-x-auto border border-line bg-raised shadow-card">
          <table className="w-full min-w-[780px] border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-line border-b bg-paper/60 font-mono text-[11px] text-ink-soft uppercase">
                <th className="px-4 py-3">{t('columns.model')}</th>
                <th className="px-4 py-3">{t('columns.category')}</th>
                <th className="px-4 py-3">{t('columns.license')}</th>
                <th className="px-4 py-3">{t('columns.preslice')}</th>
                <th className="px-4 py-3">{t('columns.status')}</th>
                <th className="px-4 py-3 text-right">{t('columns.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((item) => (
                <tr key={item.id} className="align-middle hover:bg-paper/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-ink">{item.title}</div>
                    <div className="font-mono text-[11.5px] text-ink-soft">{item.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-ink-soft">{item.primaryCategoryName}</td>
                  <td className="px-4 py-3 font-mono text-[12px] text-ink">{item.licenseType}</td>
                  <td className="px-4 py-3 font-mono text-[12px] tabular">
                    {item.slicedCount}/{item.curatedTotal}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      data-squircle={8}
                      className={cx(
                        'sq-badge inline-flex items-center border px-2 py-0.5 font-mono text-[11px] font-semibold',
                        STATUS_BADGE[item.status],
                      )}
                    >
                      {t(`status.${item.status}`)}
                    </span>
                    <div className="mt-1.5 flex flex-wrap gap-2 text-[11.5px] text-ink-soft">
                      <label className="inline-flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={item.ipCleared}
                          disabled={busyId === item.id}
                          onChange={(e) => void patchItem(item.id, { ipCleared: e.target.checked })}
                        />
                        {t('gates.ipCleared')}
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={item.noFoodSafeClaim}
                          disabled={busyId === item.id}
                          onChange={(e) => void patchItem(item.id, { noFoodSafeClaim: e.target.checked })}
                        />
                        {t('gates.noFoodSafe')}
                      </label>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      <Button
                        size="md"
                        variant="secondary"
                        tone="paper"
                        className="h-8 px-2.5 text-[12.5px]"
                        disabled={busyId === item.id}
                        onClick={() => void queuePreslice(item.id)}
                      >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        {t('actions.preslice')}
                      </Button>
                      {item.previewStorageKey && (
                        <Button
                          size="md"
                          variant="secondary"
                          tone="paper"
                          className="h-11 min-w-11 px-3 text-[12.5px]"
                          disabled={renderingId !== null || !item.renderFilament}
                          title={item.renderFilament ? undefined : t('actions.renderNoFilament')}
                          onClick={() => void createRender(item)}
                        >
                          <Camera className="size-3.5" aria-hidden="true" />
                          {renderingId === item.id ? t('actions.rendering') : t('actions.render')}
                        </Button>
                      )}
                      {item.status !== 'PUBLISHED' && (
                        <Button
                          size="md"
                          variant="primary"
                          tone="paper"
                          className="h-8 px-2.5 text-[12.5px]"
                          disabled={busyId === item.id}
                          onClick={() => void patchItem(item.id, { status: 'PUBLISHED' })}
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          {t('actions.publish')}
                        </Button>
                      )}
                      {item.status === 'PUBLISHED' && (
                        <Link
                          href={{ pathname: '/library/[slug]', params: { slug: item.slug } }}
                          className="inline-flex h-8 items-center gap-1 px-2.5 text-[12.5px] font-medium text-ink-soft hover:text-ink"
                        >
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                          {t('actions.viewPublic')}
                        </Link>
                      )}
                      {item.status !== 'ARCHIVED' && (
                        <Button
                          size="md"
                          variant="secondary"
                          tone="paper"
                          className="h-8 px-2.5 text-[12.5px]"
                          disabled={busyId === item.id}
                          onClick={() => void patchItem(item.id, { status: 'ARCHIVED' })}
                        >
                          {t('actions.archive')}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'create' && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          data-squircle={14}
          className="sq-tile grid gap-4 border border-line bg-raised p-6 shadow-card sm:grid-cols-2"
        >
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.titleId')}
            <input name="title" required className="sq-control h-10 border border-line px-3" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.titleEn')}
            <input name="titleEn" className="sq-control h-10 border border-line px-3" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink sm:col-span-2">
            {t('form.descriptionId')}
            <textarea name="description" required rows={2} className="sq-control border border-line p-3" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink sm:col-span-2">
            {t('form.descriptionEn')}
            <textarea name="descriptionEn" rows={2} className="sq-control border border-line p-3" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.category')}
            <select
              name="primaryCategoryId"
              required
              className="sq-control h-10 border border-line bg-raised px-3"
            >
              {flatCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.tags')}
            <input
              name="tags"
              placeholder="stand hp, meja"
              className="sq-control h-10 border border-line px-3"
            />
          </label>
          <fieldset className="flex flex-wrap gap-3 text-[13px] text-ink sm:col-span-2">
            <legend className="mb-1 text-[13px] font-medium">{t('form.materials')}</legend>
            {['PLA', 'PETG'].map((mat) => (
              <label key={mat} className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  name="allowedMaterialCodes"
                  value={mat}
                  defaultChecked={mat === 'PLA'}
                />
                {mat}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.designSource')}
            <select
              name="designSource"
              defaultValue="SAF_OWNED"
              className="sq-control h-10 border border-line bg-raised px-3"
            >
              <option value="SAF_OWNED">SAF_OWNED</option>
              <option value="COMMUNITY">COMMUNITY</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.licenseType')}
            <select
              name="licenseType"
              defaultValue="SAF_OWNED"
              className="sq-control h-10 border border-line bg-raised px-3"
            >
              <option value="SAF_OWNED">SAF_OWNED</option>
              <option value="CC0">CC0</option>
              <option value="CC_BY">CC_BY</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.creatorName')}
            <input name="creatorName" className="sq-control h-10 border border-line px-3" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.originalTitle')}
            <input name="originalTitle" className="sq-control h-10 border border-line px-3" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.sourceUrl')}
            <input name="sourceUrl" type="url" className="sq-control h-10 border border-line px-3" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
              {t('form.licenseVersion')}
              <input
                name="licenseVersion"
                placeholder="4.0"
                className="sq-control h-10 border border-line px-3"
              />
            </label>
            <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
              {t('form.retrievedAt')}
              <input
                name="retrievedAt"
                placeholder="2026-11-28"
                className="sq-control h-10 border border-line px-3"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.modelFile')}
            <input name="modelFile" type="file" accept=".stl,.3mf,.obj" required className="text-[13px]" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink">
            {t('form.photos')}
            <input
              name="photos"
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              multiple
              className="text-[13px]"
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-ink sm:col-span-2">
            {t('form.proofFile')}
            <input name="proofFile" type="file" accept=".png,.jpg,.jpeg,.pdf" className="text-[13px]" />
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" tone="paper" disabled={submitting}>
              {submitting ? t('form.submitting') : t('form.submit')}
            </Button>
          </div>
        </form>
      )}

      {tab === 'bulk' && (
        <form
          onSubmit={(e) => void handleBulk(e)}
          data-squircle={14}
          className="sq-tile flex flex-col gap-4 border border-line bg-raised p-6 shadow-card"
        >
          <p className="text-[14px] text-ink-soft">{t('bulk.hint')}</p>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
            {t('bulk.file')}
            <input name="file" type="file" accept=".zip" required className="text-[13px]" />
          </label>
          <div>
            <Button type="submit" variant="primary" tone="paper" disabled={submitting}>
              <UploadCloud className="size-4" aria-hidden="true" />
              {submitting ? t('bulk.importing') : t('bulk.submit')}
            </Button>
          </div>
        </form>
      )}

      {tab === 'misses' && (
        <div data-squircle={14} className="sq-tile overflow-x-auto border border-line bg-raised shadow-card">
          {misses.length === 0 ? (
            <p className="p-6 text-[14px] text-ink-soft">{t('misses.empty')}</p>
          ) : (
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-line border-b bg-paper/60 font-mono text-[11px] text-ink-soft uppercase">
                  <th className="px-4 py-3">{t('misses.query')}</th>
                  <th className="px-4 py-3">{t('misses.hits')}</th>
                  <th className="px-4 py-3">{t('misses.lastSeen')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {misses.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium text-ink">{m.normalizedQuery}</td>
                    <td className="px-4 py-3 font-mono tabular">{m.hitCount}</td>
                    <td className="px-4 py-3 font-mono text-[12px] text-ink-soft">
                      {format.dateTime(new Date(m.lastSearchedAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

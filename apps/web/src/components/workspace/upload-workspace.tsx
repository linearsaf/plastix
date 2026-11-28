'use client';

import { Check, ShoppingBag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Link } from '@/i18n/navigation.ts';
import { ensureAnonymousSession } from '@/lib/auth/client.ts';
import { notifyCartChanged } from '@/lib/cart/cart-store.ts';
import { cx } from '@/lib/cx.ts';
import { disposeModel } from '@/lib/dispose-model.ts';
import { unitSuspicion } from '@/lib/model/units.ts';
import type { CartSnapshot } from '@/lib/server/cart.ts';
import { type Catalog, fetchCatalog } from '@/lib/workspace/api.ts';
import {
  type Defaults,
  type Item,
  itemsReducer,
  jobIdOf,
  newItem,
  type Settings,
  totalScaleBp,
} from '@/lib/workspace/items.ts';
import { ChecksList } from './checks-list.tsx';
import { MobileSummary } from './mobile-summary.tsx';
import { ObjectList, useItemName } from './object-list.tsx';
import { ObjectsChoiceDialog } from './objects-choice-dialog.tsx';
import { ResultPanel } from './result-panel.tsx';
import { RightsCheck } from './rights-check.tsx';
import { SettingsPanel } from './settings-panel.tsx';
import { UnitPrompt } from './unit-prompt.tsx';
import { type IntakeResult, useIntake } from './use-intake.ts';
import { ItemDriver } from './use-item-driver.ts';
import { useQuoteUrl } from './use-quote-url.ts';
import { WorkspaceStage } from './workspace-stage.tsx';

export const MODEL_FILE_ACCEPT = '.stl,.3mf,.obj';
const FALLBACK_DEFAULTS: Defaults = { materialCode: 'PLA', presetCode: 'standar' };

function defaultsOf(catalog: Catalog | undefined): Defaults {
  if (!catalog) return FALLBACK_DEFAULTS;
  return {
    materialCode: catalog.materials[0]?.code ?? FALLBACK_DEFAULTS.materialCode,
    presetCode: catalog.presets.find((p) => p.isDefault)?.code ?? FALLBACK_DEFAULTS.presetCode,
  };
}

/**
 * The upload workspace (`/unggah`): files become items (rights first, then reading in the browser,
 * then "pisah"/"bersama" for a multi-object 3MF), each item uploads and is quoted by real slicing
 * with live progress, and the jobs live in `?q=` so a reload finds the results again.
 */
export function UploadWorkspace() {
  const t = useTranslations('workspace');
  const name = useItemName();
  const [catalog, setCatalog] = useState<Catalog>();
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [items, dispatch] = useReducer(itemsReducer, []);
  const [selectedKey, setSelectedKey] = useState<string>();
  const [rights, setRights] = useState(false);
  const [cartStatus, setCartStatus] = useState<{
    key: string;
    state: 'idle' | 'adding' | 'added' | 'error';
  }>({ key: '', state: 'idle' });
  const fileInput = useRef<HTMLInputElement>(null);
  const resultBlock = useRef<HTMLDivElement>(null);
  const replaceTarget = useRef<string | undefined>(undefined);
  const defaults = useRef(FALLBACK_DEFAULTS);
  defaults.current = defaultsOf(catalog);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const onSources = useCallback(({ sources, replace }: IntakeResult) => {
    const made = sources.map(({ source, name: itemName }) => newItem(source, itemName, defaults.current));
    const [first, ...rest] = made;
    if (!first) return;
    if (replace && itemsRef.current.some((item) => item.key === replace)) {
      dispatch({
        type: 'source',
        key: replace,
        source: first.source as NonNullable<Item['source']>,
        name: first.name,
      });
      if (rest.length > 0) dispatch({ type: 'add', items: rest });
      setSelectedKey(replace);
    } else {
      dispatch({ type: 'add', items: made });
      setSelectedKey(first.key);
    }
  }, []);
  const intake = useIntake(rights, onSources);
  const { add } = intake;

  useEffect(() => {
    const controller = new AbortController();
    fetchCatalog(controller.signal)
      .then(setCatalog)
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setCatalogFailed(true);
      });
    return () => controller.abort();
  }, []);

  const { forget } = useQuoteUrl({
    items,
    dispatch,
    defaults: () => defaults.current,
    onFiles: add,
    onRestored: setSelectedKey,
  });

  const selected = items.find((item) => item.key === selectedKey) ?? items[0];
  const selectedIndex = selected ? items.indexOf(selected) : -1;
  const pipeline = intake.pipeline;
  const source = selected?.source;
  const rotation = selected?.rotation;
  const scale = selected ? totalScaleBp(selected) / 10_000 : 1;
  const itemName = selected?.name ?? '';
  const preview = useMemo(
    () =>
      source && pipeline && rotation
        ? source.volumes || source.filamentColors || source.paintSimplified
          ? pipeline.previewModel(itemName, source.geometries, rotation, scale, {
              volumes: source.volumes,
              filamentColors: source.filamentColors,
              paintSimplified: source.paintSimplified,
            })
          : pipeline.previewModel(itemName, source.geometries, rotation, scale)
        : undefined,
    [source, pipeline, rotation, scale, itemName],
  );
  useEffect(() => () => preview && disposeModel(preview), [preview]);

  const change = (settings: Settings) => selected && dispatch({ type: 'set', key: selected.key, settings });
  const autoOrient = () => source && change({ rotation: source.autoRotation });

  function choose(replace?: string) {
    replaceTarget.current = replace;
    fileInput.current?.click();
  }

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    // Reset so choosing the same file again still fires a change.
    event.target.value = '';
    if (files.length > 0) add(files, replaceTarget.current);
    replaceTarget.current = undefined;
  }

  function remove(key: string) {
    const index = items.findIndex((item) => item.key === key);
    dispatch({ type: 'remove', key });
    forget(key);
    if (key === selected?.key) setSelectedKey(items[index + 1]?.key ?? items[index - 1]?.key);
  }

  const suspicion = source && !selected?.unitAnswered ? unitSuspicion(source.sizeMm) : null;
  const result = selected?.quote.state === 'done' ? selected.quote.result : undefined;
  const addableModelId = selected ? (result?.modelFileId ?? selected.modelFileId) : undefined;
  const canSaveToCart = Boolean(
    selected &&
      result &&
      result.status !== 'REJECT' &&
      addableModelId &&
      (result.sliceResultId || result.assessmentId),
  );
  const activeCartState = selected && cartStatus.key === selected.key ? cartStatus.state : 'idle';

  async function addSelectedToCart() {
    if (!selected || !result || !addableModelId) return;
    setCartStatus({ key: selected.key, state: 'adding' });
    try {
      await ensureAnonymousSession();
      const filamentIds = selected.slotFilamentIds?.filter((id): id is string => Boolean(id));
      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemType: 'UPLOAD_PRINT',
          modelFileId: addableModelId,
          ...(result.sliceResultId ? { sliceResultId: result.sliceResultId } : {}),
          ...(result.assessmentId ? { assessmentId: result.assessmentId } : {}),
          materialCode: selected.materialCode,
          presetCode: selected.presetCode,
          ...(selected.filamentId ? { filamentId: selected.filamentId } : {}),
          ...(filamentIds && filamentIds.length > 0 ? { filamentIds } : {}),
          scaleFactorBp: totalScaleBp(selected),
          quantity: selected.quantity,
          quoteExpiresAt: result.expiresAt,
        }),
      });
      if (!res.ok) {
        setCartStatus({ key: selected.key, state: 'error' });
        return;
      }
      const snapshot = (await res.json()) as CartSnapshot;
      notifyCartChanged(snapshot.itemCount);
      setCartStatus({ key: selected.key, state: 'added' });
    } catch {
      setCartStatus({ key: selected.key, state: 'error' });
    }
  }

  return (
    <div
      className={cx(
        'mx-auto grid max-w-[1440px] grid-cols-1 gap-5 px-4 pt-6 pb-10 sm:px-10 lg:grid-cols-[440px_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-[22px] lg:pb-[30px] xl:grid-cols-[500px_minmax(0,1fr)] xl:gap-x-[60px]',
        // Room for the phone summary bar, so it never covers the last lines.
        selected && 'max-lg:pb-[calc(104px+env(safe-area-inset-bottom,0px))]',
      )}
    >
      <header className="flex flex-col gap-2 lg:col-start-1 lg:row-start-1 lg:pt-4">
        <h1 className="display text-[26px] leading-none text-ink sm:text-[30px]">{t('title')}</h1>
        <p className="max-w-[46ch] text-[15px] leading-[1.55] text-pretty text-ink-soft">{t('lede')}</p>
      </header>

      <WorkspaceStage
        selected={selected}
        selectedName={selected ? name(selected, selectedIndex) : ''}
        preview={preview}
        catalog={catalog}
        rights={rights}
        onRightsChange={setRights}
        onChange={change}
        intake={intake}
        onChoose={choose}
        onAuto={autoOrient}
        onRotate={(axis) =>
          selected && pipeline && change({ rotation: pipeline.rotate90(selected.rotation, axis) })
        }
        onReset={() => change({ rotation: [0, 0, 0] })}
      />

      <section
        aria-label={t('settings.label')}
        data-squircle={28}
        className="@container sq-panel surface-glacier min-w-0 self-start overflow-hidden text-ink shadow-card lg:col-start-1 lg:row-start-2"
      >
        {items.length > 0 && !rights && (
          <div className="border-ink/10 border-b px-5 py-2">
            <RightsCheck checked={rights} onChange={setRights} />
          </div>
        )}
        {items.length > 0 && (
          <ObjectList
            items={items}
            selectedKey={selected?.key}
            onSelect={setSelectedKey}
            onRemove={remove}
            onAdd={() => choose()}
          />
        )}
        {suspicion && source && selected && (
          <div className="border-ink/10 border-b">
            <UnitPrompt
              suspicion={suspicion}
              largestMm={Math.max(...source.sizeMm)}
              onAnswer={(factor) => dispatch({ type: 'unit', key: selected.key, factor })}
            />
          </div>
        )}
        <div ref={resultBlock}>
          <ResultPanel
            item={selected}
            reading={Boolean(intake.reading)}
            onRetry={() =>
              selected &&
              dispatch({
                // A failed upload uploads again; a restored job without its file is read again
                // (it cannot be re-sliced); anything else asks for the slice again.
                type:
                  selected.upload.state === 'error'
                    ? 'retryUpload'
                    : !selected.modelFileId && jobIdOf(selected)
                      ? 'retryRead'
                      : 'requote',
                key: selected.key,
              })
            }
            onReupload={() => selected && choose(selected.key)}
            onPickAgain={() => selected && choose(selected.key)}
          />
        </div>
        {result && selected && (
          <div className="border-ink/10 border-t">
            <ChecksList
              result={result}
              scaleBp={selected.scaleBp}
              disabled={!selected.source}
              onScaleTo={(scaleBp) => change({ scaleBp })}
              onAutoOrient={autoOrient}
            />
          </div>
        )}
        {selected?.source && catalog && (
          <SettingsPanel item={selected} catalog={catalog} onChange={change} sizeMm={preview?.sizeMm} />
        )}
        {selected && !selected.source && (
          <p className="border-ink/10 border-t px-5 py-3.5 text-[13px] leading-5 text-glacier-ink">
            {t('settings.noFile')}
          </p>
        )}
        {catalogFailed && (
          <p role="alert" className="border-ink/10 border-t px-5 py-3.5 text-[13px] leading-5 text-fail">
            {t('settings.catalogError')}
          </p>
        )}
        {!selected && (
          <p className="border-ink/10 border-t px-5 py-3.5 text-[13px] leading-5 text-glacier-ink">
            {t('settings.empty')}
          </p>
        )}
        {canSaveToCart && result && (
          <div className="flex flex-col gap-2.5 border-ink/10 border-t px-5 py-3.5">
            <Button
              type="button"
              variant="primary"
              tone="glacier"
              size="md"
              disabled={activeCartState === 'adding'}
              loading={activeCartState === 'adding'}
              onClick={() => void addSelectedToCart()}
              className="w-full"
            >
              <ShoppingBag className="size-4" aria-hidden="true" />
              {activeCartState === 'adding' ? t('cart.adding') : t('cart.add')}
            </Button>
            {result.status === 'MANUAL_REVIEW' && (
              <p className="text-[12px] text-glacier-ink">{t('cart.needsReviewNote')}</p>
            )}
            {activeCartState === 'added' && (
              <div role="status" className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="inline-flex items-center gap-1 font-medium text-ink">
                  <Check className="size-3.5 text-ok-ink" aria-hidden="true" />
                  {t('cart.added')}
                </span>
                <Link href="/keranjang" className="font-mono font-semibold text-racing hover:underline">
                  {t('cart.viewCart')}
                </Link>
              </div>
            )}
            {activeCartState === 'error' && (
              <p role="alert" className="text-[12px] font-medium text-fail">
                {t('cart.error')}
              </p>
            )}
          </div>
        )}
        <p className="border-ink/10 border-t px-5 py-3.5 text-[12.5px] leading-[1.45] text-pretty text-glacier-ink">
          {t('result.orderSoon')}
        </p>
      </section>

      <MobileSummary
        item={selected}
        name={selected ? name(selected, selectedIndex) : ''}
        target={resultBlock}
      />

      {items.map((item) => (
        <ItemDriver key={item.key} item={item} dispatch={dispatch} />
      ))}
      <ObjectsChoiceDialog pending={intake.choice} onChoose={intake.choose} onCancel={intake.cancelChoice} />
      <input
        ref={fileInput}
        type="file"
        accept={MODEL_FILE_ACCEPT}
        multiple
        hidden
        tabIndex={-1}
        onChange={handleInput}
      />
    </div>
  );
}

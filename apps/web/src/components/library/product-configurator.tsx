'use client';

import { computeLinePrice } from '@plastix/core';
import { Calendar, Check, Clock, Minus, Plus, Scale, ShoppingBag } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Link } from '@/i18n/navigation.ts';
import { ensureAnonymousSession } from '@/lib/auth/client.ts';
import { notifyCartChanged } from '@/lib/cart/cart-store.ts';
import { cx } from '@/lib/cx.ts';
import { formatIdr, splitDuration } from '@/lib/library-format.ts';
import type { CartSnapshot } from '@/lib/server/cart.ts';
import type {
  CatalogProductDetail,
  ProductFilamentOption,
  ProductSliceOption,
} from '@/lib/server/library.ts';

export interface ProductConfiguratorProps {
  product: CatalogProductDetail;
  /** The material and the active filament per AMS slot (one entry for a single colour). */
  onSelectionChange?: (selection: ProductSelection) => void;
}

export interface ProductSelection {
  materialCode: string;
  filaments: ProductFilamentOption[];
}

const MAX_QTY = 100;

export function ProductConfigurator({ product, onSelectionChange }: ProductConfiguratorProps) {
  const t = useTranslations('library.detail');
  const tLib = useTranslations('library');
  const tCart = useTranslations('cart');
  const locale = useLocale();

  const materials = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of product.combinations) {
      if (!seen.has(c.materialCode)) seen.set(c.materialCode, c.materialName);
    }
    return Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
  }, [product.combinations]);

  const initialCombo = product.combinations[0];
  const [materialCode, setMaterialCode] = useState(initialCombo?.materialCode ?? 'PLA');
  const [presetCode, setPresetCode] = useState(initialCombo?.presetCode ?? 'standar');
  const [selectedFilamentIds, setSelectedFilamentIds] = useState<string[]>(() => {
    if (!initialCombo) return [];
    const firstId = initialCombo.filaments[0]?.id ?? '';
    return Array.from({ length: Math.max(1, initialCombo.slotCount) }, () => firstId);
  });
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const presetsForMaterial = useMemo(
    () => product.combinations.filter((c) => c.materialCode === materialCode),
    [product.combinations, materialCode],
  );

  const combo: ProductSliceOption | undefined = useMemo(
    () => presetsForMaterial.find((c) => c.presetCode === presetCode) ?? presetsForMaterial[0],
    [presetsForMaterial, presetCode],
  );

  const isMultiSlot = Boolean(
    combo?.supportsMultiColor && combo.slotCount > 1 && combo.slotWeightsG.length === combo.slotCount,
  );

  function handleSelectMaterial(nextMaterial: string) {
    setMaterialCode(nextMaterial);
    setAdded(false);
    setError(null);
    const nextCombos = product.combinations.filter((c) => c.materialCode === nextMaterial);
    const nextCombo = nextCombos.find((c) => c.presetCode === presetCode) ?? nextCombos[0];
    if (!nextCombo) return;
    setPresetCode(nextCombo.presetCode);
    const defaultId = nextCombo.filaments[0]?.id ?? '';
    const nextIds = Array.from({ length: Math.max(1, nextCombo.slotCount) }, () => defaultId);
    setSelectedFilamentIds(nextIds);
  }

  function handleSelectPreset(nextPreset: string) {
    setPresetCode(nextPreset);
    setAdded(false);
    setError(null);
  }

  function handleSelectSlotColor(slotIdx: number, filamentId: string) {
    if (!combo) return;
    setAdded(false);
    setError(null);
    const count = isMultiSlot ? combo.slotCount : 1;
    const fallback = combo.filaments[0]?.id ?? '';
    const next = Array.from({ length: count }, (_, idx) =>
      idx === slotIdx ? filamentId : (selectedFilamentIds[idx] ?? fallback),
    );
    setSelectedFilamentIds(next);
  }

  const activeFilaments = useMemo(() => {
    if (!combo) return [];
    const fallback = combo.filaments[0];
    const count = isMultiSlot ? combo.slotCount : 1;
    return Array.from({ length: count }, (_, idx) => {
      const id = selectedFilamentIds[idx];
      return combo.filaments.find((f) => f.id === id) ?? fallback;
    }).filter((f): f is ProductFilamentOption => Boolean(f));
  }, [combo, isMultiSlot, selectedFilamentIds]);

  // Report the initial choice and every later change of material, preset or slot colour.
  useEffect(() => {
    onSelectionChange?.({ materialCode, filaments: activeFilaments });
  }, [materialCode, activeFilaments, onSelectionChange]);

  const totalPriceIdr = useMemo(() => {
    if (!combo) return 0;
    const baseFilament = activeFilaments[0] ?? combo.filaments[0];
    if (!baseFilament) return combo.cheapestPriceIdr * quantity;
    return computeLinePrice(
      isMultiSlot
        ? {
            weightGrams: combo.weightG,
            slots: combo.slotWeightsG.map((w, idx) => ({
              weightGrams: w,
              materialPricePerKg: activeFilaments[idx]?.pricePerKgIdr ?? baseFilament.pricePerKgIdr,
            })),
            printSeconds: combo.printTimeSeconds,
            quantity,
          }
        : {
            weightGrams: combo.weightG,
            printSeconds: combo.printTimeSeconds,
            quantity,
          },
      {
        ...product.pricingParams,
        materialPricePerKg: baseFilament.pricePerKgIdr,
        timeCorrectionFactor: combo.timeCorrectionFactor,
      },
    );
  }, [combo, activeFilaments, isMultiSlot, quantity, product.pricingParams]);

  const duration = splitDuration(combo?.printTimeSeconds ?? 0);
  const shipLabel = useMemo(() => {
    const dt = new Date(`${product.estimatedShipDate}T00:00:00Z`);
    if (Number.isNaN(dt.getTime())) return product.estimatedShipDate;
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  }, [product.estimatedShipDate, locale]);

  async function handleAddToCart() {
    if (!combo) return;
    setSubmitting(true);
    setError(null);
    setAdded(false);
    try {
      await ensureAnonymousSession();
      const body = isMultiSlot
        ? {
            catalogItemId: product.id,
            materialCode: combo.materialCode,
            presetCode: combo.presetCode,
            filamentIds: activeFilaments.map((f) => f.id),
            quantity,
          }
        : {
            catalogItemId: product.id,
            materialCode: combo.materialCode,
            presetCode: combo.presetCode,
            ...(activeFilaments[0]?.id ? { filamentId: activeFilaments[0].id } : {}),
            quantity,
          };

      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(t('addError'));
        return;
      }
      const snapshot = (await res.json()) as CartSnapshot;
      notifyCartChanged(snapshot.itemCount);
      setAdded(true);
    } catch {
      setError(t('addError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label={t('configure')}
      data-squircle={24}
      className="sq-tile flex flex-col gap-5 border border-line bg-raised p-5 sm:p-6"
    >
      <div>
        <h2 className="display text-[20px] text-ink">{t('configure')}</h2>
        <p className="mt-1 text-[13px] text-ink-soft">{t('curatedOnly')}</p>
      </div>

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="font-mono text-[11.5px] tracking-[0.06em] text-ink-soft uppercase">
          {t('material')}
        </legend>
        <div className="flex flex-wrap gap-2">
          {materials.map((mat) => {
            const active = mat.code === materialCode;
            return (
              <button
                key={mat.code}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectMaterial(mat.code)}
                className={cx(
                  'sq-control h-9 cursor-pointer border px-3.5 font-mono text-[13px] font-semibold transition-colors',
                  active
                    ? 'border-ink bg-ink text-raised'
                    : 'border-line bg-paper text-ink hover:border-line-strong',
                )}
              >
                {mat.name}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="font-mono text-[11.5px] tracking-[0.06em] text-ink-soft uppercase">
          {t('preset')}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {presetsForMaterial.map((opt) => {
            const active = opt.presetCode === combo?.presetCode;
            return (
              <button
                key={opt.presetCode}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPreset(opt.presetCode)}
                className={cx(
                  'sq-control flex cursor-pointer items-center justify-between border px-3 py-2 text-left transition-colors',
                  active
                    ? 'border-ink bg-ink text-raised'
                    : 'border-line bg-paper text-ink hover:border-line-strong',
                )}
              >
                <span className="text-[13.5px] font-semibold">{opt.presetName}</span>
                <span className="font-mono text-[11.5px] opacity-80">{opt.layerHeightMm} mm</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {combo && (
        <div className="flex flex-col gap-3">
          {(isMultiSlot ? combo.slotWeightsG : [combo.weightG]).map((slotWeight, slotIdx) => {
            const chosen = activeFilaments[slotIdx];
            const slotNumber = slotIdx + 1;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: ordered printer AMS slot index
              <fieldset key={slotIdx} className="m-0 flex flex-col gap-2 border-0 p-0">
                <legend className="font-mono text-[11.5px] tracking-[0.06em] text-ink-soft uppercase">
                  {isMultiSlot
                    ? `${t('slotColor', { slot: slotNumber })} · ${chosen?.colorName ?? ''} (${Math.round(slotWeight)} g)`
                    : `${t('color')} · ${chosen?.colorName ?? ''}`}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {combo.filaments.map((filament) => {
                    const active = chosen?.id === filament.id;
                    return (
                      <button
                        key={filament.id}
                        type="button"
                        aria-label={filament.colorName}
                        aria-pressed={active}
                        title={filament.colorName}
                        onClick={() => handleSelectSlotColor(slotIdx, filament.id)}
                        className={cx(
                          'sq-badge flex size-9 cursor-pointer items-center justify-center border-2 p-0.5 transition-transform',
                          active ? 'scale-105 border-ink' : 'border-line hover:border-line-strong',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="size-full rounded-[4px] inset-ring inset-ring-current/15"
                          style={{ backgroundColor: filament.colorHex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-4 border-line border-t pt-4">
        <span className="font-mono text-[12px] tracking-[0.06em] text-ink-soft uppercase">
          {t('quantity')}
        </span>
        <div className="sq-control inline-flex items-center border border-line bg-paper">
          <button
            type="button"
            aria-label="-"
            disabled={quantity <= 1}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="flex size-9 cursor-pointer items-center justify-center text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span className="min-w-10 text-center font-mono text-[14px] font-semibold text-ink">
            {quantity}
          </span>
          <button
            type="button"
            aria-label="+"
            disabled={quantity >= MAX_QTY}
            onClick={() => setQuantity((q) => Math.min(MAX_QTY, q + 1))}
            className="flex size-9 cursor-pointer items-center justify-center text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {combo && (
        <dl className="grid grid-cols-2 gap-3 border-line border-t pt-4 text-[13px]">
          <div className="flex items-center gap-2 text-ink-soft">
            <Scale className="size-4 shrink-0" aria-hidden="true" />
            <div>
              <dt className="font-mono text-[11px] uppercase">{t('weight')}</dt>
              <dd className="font-mono font-semibold text-ink">
                {tCart('weight', { weight: Math.round(combo.weightG * quantity) })}
              </dd>
            </div>
          </div>
          <div className="flex items-center gap-2 text-ink-soft">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            <div>
              <dt className="font-mono text-[11px] uppercase">{t('printTime')}</dt>
              <dd className="font-mono font-semibold text-ink">{tLib('printTime', duration)}</dd>
            </div>
          </div>
          <div className="col-span-2 flex items-center gap-2 text-ink-soft">
            <Calendar className="size-4 shrink-0" aria-hidden="true" />
            <div>
              <dt className="font-mono text-[11px] uppercase">{t('estimatedShip')}</dt>
              <dd className="font-mono font-semibold text-ink">
                {shipLabel}{' '}
                <span className="font-sans text-[12px] font-normal text-ink-soft">
                  — {t('estimatedShipHint')}
                </span>
              </dd>
            </div>
          </div>
        </dl>
      )}

      <div className="border-line border-t pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-[12px] tracking-[0.06em] text-ink-soft uppercase">
            {t('price')}
          </span>
          {product.provisional && (
            <span className="sq-badge border border-line bg-paper px-2 py-0.5 font-mono text-[11px] text-ink-soft">
              {t('provisionalPrice')}
            </span>
          )}
        </div>
        <p data-testid="product-price" className="mt-1 font-mono text-[28px] font-bold text-ink">
          Rp {formatIdr(totalPriceIdr)}
        </p>
        {product.provisional && <p className="mt-1 text-[12px] text-ink-soft">{t('provisionalNote')}</p>}
      </div>

      <Button
        type="button"
        variant="primary"
        size="lg"
        disabled={!combo || submitting}
        loading={submitting}
        onClick={() => void handleAddToCart()}
        className="w-full"
      >
        <ShoppingBag className="size-4" aria-hidden="true" />
        {submitting ? t('adding') : t('addToCart')}
      </Button>

      {error && (
        <p role="alert" className="text-[13px] font-medium text-fail">
          {error}
        </p>
      )}

      {added && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border border-line bg-glacier/25 px-3.5 py-2.5 text-[13.5px] text-ink"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Check className="size-4 text-ok" aria-hidden="true" />
            {t('added')}
          </span>
          <Link
            href="/keranjang"
            className="font-mono text-[12.5px] font-semibold text-racing hover:underline"
          >
            {t('viewCart')}
          </Link>
        </div>
      )}
    </section>
  );
}

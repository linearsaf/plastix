'use client';

import type { Destination, ShippingService } from '@plastix/core';
import type { PaymentMethod } from '@plastix/duitku';
import { Box, Check, LoaderCircle, Plus } from 'lucide-react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { FormMessage } from '@/components/ui/form-message.tsx';
import { Link, useRouter } from '@/i18n/navigation.ts';
import { notifyCartChanged } from '@/lib/cart/cart-store.ts';
import { cx } from '@/lib/cx.ts';
import { catalogMediaUrl, formatIdr } from '@/lib/library-format.ts';
import type { SerializedAddress } from '@/lib/orders-types.ts';
import type { CartSnapshot } from '@/lib/server/cart.ts';
import type { ParcelCalculation } from '@/lib/server/shipping.ts';

export interface CheckoutFlowProps {
  cart: CartSnapshot;
  savedAddresses: SerializedAddress[];
  checkoutAllowed: boolean;
  estimatedShipDate: string;
}

interface AddressFormState {
  label: string;
  recipientName: string;
  phone: string;
  street: string;
  destinationId: string;
  provinceName: string;
  cityName: string;
  districtName: string;
  postalCode: string;
  saveAddress: boolean;
}

const INPUT_CLASS =
  'sq-control h-12 w-full border border-line-strong bg-raised px-3.5 text-[15px] text-ink placeholder:text-ink-muted transition-[border-color] duration-(--duration-fast) ease-out hover:border-glacier-deep focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-glacier-deep user-invalid:border-fail';

const LABEL_CLASS = 'flex flex-col gap-1.5 text-[13px] font-semibold text-ink';

function parseDestinationLabel(dest: Destination): {
  districtName: string;
  cityName: string;
  provinceName: string;
  postalCode: string;
} {
  const parts = dest.label
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^\d{5}$/.test(p));
  const provinceName = parts.at(-1) ?? 'Jawa Timur';
  const cityName = parts.at(-2) ?? parts[0] ?? 'Surabaya';
  const districtName = parts[0] ?? cityName;
  return {
    districtName,
    cityName,
    provinceName,
    postalCode: dest.zipCode,
  };
}

function StepHeader({ step, title, right }: { step: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
      <div className="flex items-center gap-3">
        <span
          data-squircle={8}
          className="sq-badge border border-line bg-paper px-2 py-0.5 font-mono text-[11px] font-semibold tracking-[0.04em] text-ink-soft"
        >
          {step}
        </span>
        <h2 className="font-stretch-[110%] text-[16px] font-extrabold tracking-[-0.01em] text-ink">
          {title}
        </h2>
      </div>
      {right}
    </div>
  );
}

function SelectionCheck({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-squircle={8}
      className={cx(
        'sq-badge grid size-5 shrink-0 place-items-center border transition-colors duration-(--duration-fast) ease-out',
        selected
          ? 'border-glacier-border bg-glacier/35 text-ink'
          : 'border-line-strong bg-raised text-transparent',
      )}
    >
      <Check className="size-3.5" strokeWidth={2.5} />
    </span>
  );
}

export function CheckoutFlow({
  cart,
  savedAddresses,
  checkoutAllowed,
  estimatedShipDate,
}: CheckoutFlowProps) {
  const t = useTranslations('checkout');
  const locale = useLocale();
  const router = useRouter();

  const initialMode: 'saved' | 'new' = savedAddresses.length > 0 ? 'saved' : 'new';
  const [addressMode, setAddressMode] = useState<'saved' | 'new'>(initialMode);
  const [selectedAddressId, setSelectedAddressId] = useState<string>(savedAddresses[0]?.id ?? '');

  const [form, setForm] = useState<AddressFormState>({
    label: 'Rumah',
    recipientName: '',
    phone: '',
    street: '',
    destinationId: '',
    provinceName: '',
    cityName: '',
    districtName: '',
    postalCode: '',
    saveAddress: true,
  });

  const [destQuery, setDestQuery] = useState('');
  const [destResults, setDestResults] = useState<Destination[]>([]);
  const [destLoading, setDestLoading] = useState(false);

  const [parcel, setParcel] = useState<ParcelCalculation | null>(null);
  const [services, setServices] = useState<ShippingService[]>([]);
  const [selectedServiceCode, setSelectedServiceCode] = useState('');
  const [ratesLoading, setRatesLoading] = useState(false);

  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [methodsSimulator, setMethodsSimulator] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('');
  const [methodsLoading, setMethodsLoading] = useState(false);

  const [customerNotes, setCustomerNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeAddress =
    addressMode === 'saved' ? (savedAddresses.find((a) => a.id === selectedAddressId) ?? null) : null;
  const activeDestinationId =
    addressMode === 'saved' ? (activeAddress?.destinationId ?? '') : form.destinationId;

  const selectedService = services.find((s) => s.service === selectedServiceCode) ?? null;
  const selectedMethod = methods.find((m) => m.paymentMethod === selectedPaymentMethod) ?? null;
  const shippingCostIdr = selectedService?.costIdr ?? 0;
  const totalIdr = cart.subtotalIdr + shippingCostIdr;

  // Debounced RajaOngkir destination search while editing a new address.
  useEffect(() => {
    if (addressMode !== 'new' || form.destinationId) {
      setDestResults([]);
      setDestLoading(false);
      return;
    }
    const q = destQuery.trim();
    if (q.length < 2) {
      setDestResults([]);
      setDestLoading(false);
      return;
    }
    let active = true;
    setDestLoading(true);
    const timer = setTimeout(() => {
      void fetch(`/api/shipping/destinations?q=${encodeURIComponent(q)}`)
        .then(async (res) => {
          if (!res.ok) return { destinations: [] as Destination[] };
          return (await res.json()) as { destinations: Destination[] };
        })
        .then((data) => {
          if (!active) return;
          setDestResults(data.destinations ?? []);
        })
        .catch(() => {
          if (active) setDestResults([]);
        })
        .finally(() => {
          if (active) setDestLoading(false);
        });
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [addressMode, destQuery, form.destinationId]);

  // Fetch J&T shipping rates whenever destination changes.
  useEffect(() => {
    if (!activeDestinationId) {
      setParcel(null);
      setServices([]);
      setSelectedServiceCode('');
      return;
    }
    let active = true;
    setRatesLoading(true);
    void fetch('/api/shipping/rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destinationId: activeDestinationId }),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { parcel: ParcelCalculation; services: ShippingService[] };
      })
      .then((data) => {
        if (!active || !data) return;
        setParcel(data.parcel);
        setServices(data.services);
        setSelectedServiceCode((prev) =>
          data.services.some((s) => s.service === prev) ? prev : (data.services[0]?.service ?? ''),
        );
      })
      .catch(() => {
        if (!active) return;
        setServices([]);
      })
      .finally(() => {
        if (active) setRatesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeDestinationId]);

  // Fetch available Duitku payment channels for the current total amount.
  useEffect(() => {
    if (totalIdr <= 0) return;
    let active = true;
    setMethodsLoading(true);
    void fetch(`/api/checkout/methods?amount=${totalIdr}`)
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { methods: PaymentMethod[]; simulator: boolean };
      })
      .then((data) => {
        if (!active || !data) return;
        setMethods(data.methods);
        setMethodsSimulator(Boolean(data.simulator));
        setSelectedPaymentMethod((prev) =>
          data.methods.some((m) => m.paymentMethod === prev) ? prev : (data.methods[0]?.paymentMethod ?? ''),
        );
      })
      .catch(() => {
        if (active) setMethods([]);
      })
      .finally(() => {
        if (active) setMethodsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [totalIdr]);

  function selectDestination(dest: Destination) {
    const parsed = parseDestinationLabel(dest);
    setForm((prev) => ({
      ...prev,
      destinationId: dest.id,
      provinceName: parsed.provinceName,
      cityName: parsed.cityName,
      districtName: parsed.districtName,
      postalCode: parsed.postalCode,
    }));
    setDestQuery(dest.label);
    setDestResults([]);
  }

  function mapErrorReason(reason: string | undefined, fallback?: string): string {
    switch (reason) {
      case 'email_unverified':
        return t('errors.email_unverified');
      case 'soft_launch_restricted':
        return t('errors.soft_launch_restricted');
      case 'cart_blocked':
        return t('errors.cart_blocked');
      case 'invalid_shipping':
        return t('errors.invalid_shipping');
      case 'invalid_address':
      case 'invalid_request':
        return t('errors.invalid_address');
      default:
        return fallback ?? t('errors.generic');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const payload =
        addressMode === 'saved'
          ? {
              addressId: selectedAddressId,
              serviceCode: selectedServiceCode,
              paymentMethod: selectedPaymentMethod,
              customerNotes: customerNotes.trim() || undefined,
              locale: locale === 'en' ? 'en' : 'id',
            }
          : {
              address: {
                label: form.label.trim() || 'Rumah',
                recipientName: form.recipientName.trim(),
                phone: form.phone.trim(),
                street: form.street.trim(),
                destinationId: form.destinationId,
                provinceName: form.provinceName.trim(),
                cityName: form.cityName.trim(),
                districtName: form.districtName.trim(),
                postalCode: form.postalCode.trim() || undefined,
                isDefault: form.saveAddress,
              },
              saveAddress: form.saveAddress,
              serviceCode: selectedServiceCode,
              paymentMethod: selectedPaymentMethod,
              customerNotes: customerNotes.trim() || undefined,
              locale: locale === 'en' ? 'en' : 'id',
            };

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        order?: { orderNumber: string };
        reason?: string;
        message?: string;
      };
      if (!res.ok || !body.order) {
        setErrorMsg(mapErrorReason(body.reason, body.message));
        return;
      }
      notifyCartChanged(0);
      router.push({
        pathname: '/pesanan/[orderNumber]',
        params: { orderNumber: body.order.orderNumber },
      });
    } catch {
      setErrorMsg(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  }

  const newAddressValid =
    addressMode === 'new' &&
    form.recipientName.trim().length >= 2 &&
    form.phone.trim().length >= 8 &&
    form.street.trim().length >= 5 &&
    form.destinationId.length > 0 &&
    form.provinceName.trim().length >= 2 &&
    form.cityName.trim().length >= 2 &&
    form.districtName.trim().length >= 1;

  const addressReady = addressMode === 'saved' ? Boolean(activeAddress) : newAddressValid;
  const canSubmit =
    checkoutAllowed &&
    cart.items.length > 0 &&
    cart.checkoutBlockedReasons.length === 0 &&
    addressReady &&
    Boolean(selectedServiceCode) &&
    Boolean(selectedPaymentMethod) &&
    !submitting;

  if (cart.items.length === 0 || cart.checkoutBlockedReasons.length > 0) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-10">
        <div
          data-squircle={28}
          className="sq-panel flex flex-col items-center gap-4 border border-line bg-raised p-10 text-center shadow-card"
        >
          <h1 className="display text-[24px] text-ink">{t('blockedTitle')}</h1>
          <p className="max-w-md text-[15px] text-ink-soft">{t('blockedBody')}</p>
          <Button variant="primary" size="lg" href="/keranjang">
            {t('backToCart')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto flex max-w-[1440px] flex-col gap-7 px-4 py-8 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="display text-[30px] leading-tight text-ink sm:text-[40px]">{t('title')}</h1>
          <p className="mt-1.5 text-[15px] text-ink-soft">{t('lede')}</p>
        </div>
        <Link
          href="/keranjang"
          className="text-[14px] font-semibold text-ink underline decoration-line-strong decoration-1 underline-offset-4 transition-[text-decoration-color] duration-(--duration-fast) hover:decoration-glacier-deep"
        >
          {t('backToCart')}
        </Link>
      </div>

      {!checkoutAllowed && <FormMessage kind="error">{t('softLaunchBanner')}</FormMessage>}

      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {/* 01. Shipping address — overflow visible so floating destination listbox is never clipped */}
          <section data-squircle={28} className="sq-panel relative border border-line bg-raised shadow-card">
            <StepHeader
              step="01"
              title={t('address.title')}
              right={
                savedAddresses.length > 0 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setAddressMode((m) => (m === 'saved' ? 'new' : 'saved'))}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {addressMode === 'saved' ? t('address.new') : t('address.useSaved')}
                  </Button>
                ) : undefined
              }
            />

            <div className="p-5 sm:p-6">
              {addressMode === 'saved' && savedAddresses.length > 0 ? (
                <div
                  data-squircle={16}
                  className="sq-group grid gap-1.5 border border-line bg-ink/[0.04] p-1.5 sm:grid-cols-2"
                >
                  {savedAddresses.map((addr) => {
                    const selected = addr.id === selectedAddressId;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => setSelectedAddressId(addr.id)}
                        data-squircle={14}
                        aria-pressed={selected}
                        className={cx(
                          'sq-tile flex cursor-pointer flex-col gap-1 border p-4 text-left transition-[background-color,border-color,box-shadow,color] duration-(--duration-fast) ease-out',
                          selected
                            ? 'border-glacier-deep bg-raised text-ink shadow-pop'
                            : 'border-transparent bg-transparent text-ink-soft hover:bg-raised/70 hover:text-ink',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-bold text-ink">
                            {addr.label} · {addr.recipientName}
                          </span>
                          <SelectionCheck selected={selected} />
                        </div>
                        <span className="font-mono text-[12px] text-ink-soft tabular">{addr.phone}</span>
                        <span className="text-[13px] leading-snug text-ink-soft">
                          {addr.street}, {addr.districtName}, {addr.cityName}, {addr.provinceName}{' '}
                          {addr.postalCode ?? ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={LABEL_CLASS}>
                    <span>{t('address.label')}</span>
                    <input
                      type="text"
                      data-squircle={12}
                      value={form.label}
                      onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                      className={INPUT_CLASS}
                      required
                    />
                  </label>

                  <label className={LABEL_CLASS}>
                    <span>{t('address.recipientName')}</span>
                    <input
                      type="text"
                      data-squircle={12}
                      value={form.recipientName}
                      onChange={(e) => setForm((f) => ({ ...f, recipientName: e.target.value }))}
                      className={INPUT_CLASS}
                      required
                    />
                  </label>

                  <label className={LABEL_CLASS}>
                    <span>{t('address.phone')}</span>
                    <input
                      type="tel"
                      data-squircle={12}
                      value={form.phone}
                      onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                      className={INPUT_CLASS}
                      required
                    />
                  </label>

                  <div className="relative flex flex-col gap-1.5">
                    <label htmlFor="checkout-dest-search" className="text-[13px] font-semibold text-ink">
                      {t('address.destinationSearch')}
                    </label>
                    <input
                      id="checkout-dest-search"
                      type="text"
                      data-squircle={12}
                      value={destQuery}
                      onChange={(e) => {
                        setDestQuery(e.target.value);
                        if (form.destinationId) {
                          setForm((f) => ({ ...f, destinationId: '' }));
                        }
                      }}
                      placeholder={t('address.destinationPlaceholder')}
                      autoComplete="off"
                      className={INPUT_CLASS}
                    />
                    {destLoading && (
                      <span className="font-mono text-[11.5px] text-ink-soft">{t('address.searching')}</span>
                    )}
                    {destResults.length > 0 && (
                      <div
                        role="listbox"
                        aria-label={t('address.destinationSearch')}
                        data-squircle={14}
                        className="sq-tile absolute top-full right-0 left-0 z-20 mt-1.5 flex max-h-56 flex-col gap-0.5 overflow-y-auto border border-line-strong bg-raised p-1.5 shadow-pop"
                      >
                        {destResults.map((dest) => (
                          <button
                            key={dest.id}
                            type="button"
                            data-squircle={8}
                            onClick={() => selectDestination(dest)}
                            className="sq-badge cursor-pointer px-3 py-2 text-left text-[13.5px] font-medium text-ink transition-colors duration-(--duration-fast) hover:bg-glacier/25"
                          >
                            {dest.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <label className={cx(LABEL_CLASS, 'sm:col-span-2')}>
                    <span>{t('address.street')}</span>
                    <input
                      type="text"
                      data-squircle={12}
                      value={form.street}
                      onChange={(e) => setForm((f) => ({ ...f, street: e.target.value }))}
                      className={INPUT_CLASS}
                      required
                    />
                  </label>

                  <label className={LABEL_CLASS}>
                    <span>{t('address.districtName')}</span>
                    <input
                      type="text"
                      data-squircle={12}
                      value={form.districtName}
                      onChange={(e) => setForm((f) => ({ ...f, districtName: e.target.value }))}
                      className={INPUT_CLASS}
                      required
                    />
                  </label>

                  <label className={LABEL_CLASS}>
                    <span>{t('address.cityName')}</span>
                    <input
                      type="text"
                      data-squircle={12}
                      value={form.cityName}
                      onChange={(e) => setForm((f) => ({ ...f, cityName: e.target.value }))}
                      className={INPUT_CLASS}
                      required
                    />
                  </label>

                  <label className={LABEL_CLASS}>
                    <span>{t('address.provinceName')}</span>
                    <input
                      type="text"
                      data-squircle={12}
                      value={form.provinceName}
                      onChange={(e) => setForm((f) => ({ ...f, provinceName: e.target.value }))}
                      className={INPUT_CLASS}
                      required
                    />
                  </label>

                  <label className={LABEL_CLASS}>
                    <span>{t('address.postalCode')}</span>
                    <input
                      type="text"
                      data-squircle={12}
                      value={form.postalCode}
                      onChange={(e) => setForm((f) => ({ ...f, postalCode: e.target.value }))}
                      className={cx(INPUT_CLASS, 'font-mono tabular')}
                    />
                  </label>

                  <label className="group flex min-h-11 cursor-pointer items-center gap-3 py-1 text-[13.5px] font-medium text-ink select-none sm:col-span-2">
                    <span className="relative grid size-5 shrink-0 place-items-center">
                      <input
                        type="checkbox"
                        data-squircle={7}
                        checked={form.saveAddress}
                        onChange={(e) => setForm((f) => ({ ...f, saveAddress: e.target.checked }))}
                        className="sq-swatch peer absolute inset-0 size-full cursor-pointer appearance-none border border-ink/45 bg-raised transition-[background-color,border-color] duration-(--duration-fast) ease-out checked:border-ink checked:bg-ink group-hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-glacier-deep"
                      />
                      <Check
                        aria-hidden="true"
                        strokeWidth={2.5}
                        className="pointer-events-none relative size-3.5 text-raised opacity-0 peer-checked:opacity-100"
                      />
                    </span>
                    <span>{t('address.saveAddress')}</span>
                  </label>

                  {!form.destinationId && (
                    <p className="font-mono text-[12px] text-ink-soft sm:col-span-2">
                      {t('address.noDestination')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* 02. J&T shipping services */}
          <section
            data-squircle={28}
            className="sq-panel overflow-hidden border border-line bg-raised shadow-card"
          >
            <StepHeader
              step="02"
              title={t('shipping.title')}
              right={
                parcel ? (
                  <span className="font-mono text-[11.5px] tracking-[0.02em] text-ink-soft tabular">
                    {t('shipping.parcelNote', {
                      actual: parcel.actualWeightG,
                      billable: parcel.billableWeightGrams,
                    })}
                  </span>
                ) : undefined
              }
            />

            <div className="p-5 sm:p-6">
              {!activeDestinationId ? (
                <p className="text-[14px] text-ink-soft">{t('shipping.empty')}</p>
              ) : ratesLoading ? (
                <div className="flex items-center gap-2 text-[14px] text-ink-soft">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  <span>{t('shipping.loading')}</span>
                </div>
              ) : (
                <div
                  data-squircle={16}
                  className="sq-group grid gap-1.5 border border-line bg-ink/[0.04] p-1.5 sm:grid-cols-2"
                >
                  {services.map((svc) => {
                    const selected = svc.service === selectedServiceCode;
                    return (
                      <button
                        key={svc.service}
                        type="button"
                        onClick={() => setSelectedServiceCode(svc.service)}
                        aria-pressed={selected}
                        data-squircle={14}
                        className={cx(
                          'sq-tile flex cursor-pointer items-center justify-between gap-3 border p-4 text-left transition-[background-color,border-color,box-shadow,color] duration-(--duration-fast) ease-out',
                          selected
                            ? 'border-glacier-deep bg-raised text-ink shadow-pop'
                            : 'border-transparent bg-transparent text-ink-soft hover:bg-raised/70 hover:text-ink',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <SelectionCheck selected={selected} />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-[14px] font-bold text-ink">
                              {svc.description} ({svc.service})
                            </span>
                            <span className="text-[12.5px] text-ink-soft">
                              {t('shipping.etd', { etd: svc.etd })}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[14.5px] font-semibold text-ink tabular whitespace-nowrap [word-spacing:-0.3em]">
                          Rp {formatIdr(svc.costIdr)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 03. Payment methods */}
          <section
            data-squircle={28}
            className="sq-panel overflow-hidden border border-line bg-raised shadow-card"
          >
            <StepHeader
              step="03"
              title={t('payment.title')}
              right={
                methodsSimulator ? (
                  <span
                    data-squircle={8}
                    className="sq-badge border border-glacier-border bg-glacier/25 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-glacier-ink"
                  >
                    {t('payment.simulatorBadge')}
                  </span>
                ) : undefined
              }
            />

            <div className="p-5 sm:p-6">
              {methodsLoading && methods.length === 0 ? (
                <div className="flex items-center gap-2 text-[14px] text-ink-soft">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  <span>{t('payment.loading')}</span>
                </div>
              ) : (
                <div
                  data-squircle={16}
                  className="sq-group flex flex-col gap-1.5 border border-line bg-ink/[0.04] p-1.5"
                >
                  {methods.map((method) => {
                    const selected = method.paymentMethod === selectedPaymentMethod;
                    return (
                      <button
                        key={method.paymentMethod}
                        type="button"
                        onClick={() => setSelectedPaymentMethod(method.paymentMethod)}
                        aria-pressed={selected}
                        data-squircle={14}
                        className={cx(
                          'sq-tile flex cursor-pointer items-center justify-between gap-3 border px-4 py-3.5 text-left transition-[background-color,border-color,box-shadow,color] duration-(--duration-fast) ease-out',
                          selected
                            ? 'border-glacier-deep bg-raised text-ink shadow-pop'
                            : 'border-transparent bg-transparent text-ink-soft hover:bg-raised/70 hover:text-ink',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <SelectionCheck selected={selected} />
                          <span className="text-[14px] leading-snug font-bold text-ink">
                            {method.paymentName}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[12px] text-ink-soft tabular whitespace-nowrap">
                          {method.totalFee > 0
                            ? t('payment.fee', { fee: `Rp ${formatIdr(method.totalFee)}` })
                            : t('payment.freeFee')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 04. Customer notes */}
          <section
            data-squircle={28}
            className="sq-panel overflow-hidden border border-line bg-raised shadow-card"
          >
            <StepHeader step="04" title={t('notes.label')} />
            <div className="p-5 sm:p-6">
              <textarea
                id="checkout-notes"
                aria-label={t('notes.label')}
                rows={2}
                maxLength={500}
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                placeholder={t('notes.placeholder')}
                data-squircle={12}
                className="sq-control w-full border border-line-strong bg-raised px-3.5 py-3 text-[15px] text-ink placeholder:text-ink-muted transition-[border-color] duration-(--duration-fast) ease-out hover:border-glacier-deep focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-glacier-deep"
              />
            </div>
          </section>
        </div>

        {/* Sticky Glacier Blue summary panel matching ConfiguratorPanel & ResultPanel */}
        <aside
          data-squircle={28}
          className="sq-panel surface-glacier overflow-hidden text-ink shadow-card lg:sticky lg:top-20"
        >
          <div className="flex items-baseline justify-between border-b border-ink/10 px-5 py-4">
            <h2 className="text-[12px] font-semibold tracking-[0.06em] text-glacier-ink uppercase">
              {t('summary.title')}
            </h2>
            <span className="font-mono text-[12px] text-glacier-ink tabular">
              {t('summary.items', { count: cart.itemCount })}
            </span>
          </div>

          <ul className="flex flex-col gap-3 border-b border-ink/10 px-5 py-4">
            {cart.items.map((item) => {
              const title = locale === 'en' && item.titleEn ? item.titleEn : item.title;
              return (
                <li key={item.id} className="flex items-center gap-3">
                  <div
                    data-squircle={10}
                    className="sq-mark relative size-11 shrink-0 overflow-hidden border border-ink/10 bg-raised/80"
                  >
                    {item.thumbnailKey ? (
                      <Image
                        src={catalogMediaUrl(item.thumbnailKey)}
                        alt={title}
                        fill
                        sizes="44px"
                        unoptimized
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-glacier-ink">
                        <Box className="size-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold text-ink">{title}</p>
                    <p className="text-[12px] text-glacier-ink">
                      {item.quantity}x · {item.materialName} · {item.presetName}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[13.5px] font-semibold text-ink tabular whitespace-nowrap [word-spacing:-0.3em]">
                    Rp {formatIdr(item.linePriceIdr)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-col gap-2 border-b border-ink/10 bg-raised/25 px-5 py-4 text-[13.5px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-glacier-ink">{t('summary.subtotal')}</span>
              <span className="font-mono text-[14px] text-ink tabular whitespace-nowrap [word-spacing:-0.3em]">
                Rp {formatIdr(cart.subtotalIdr)}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-glacier-ink">
                {t('summary.shipping')}
                {selectedService ? ` (${selectedService.service})` : ''}
              </span>
              <span className="font-mono text-[14px] text-ink tabular whitespace-nowrap [word-spacing:-0.3em]">
                Rp {formatIdr(shippingCostIdr)}
              </span>
            </div>
            {selectedMethod && (
              <p className="pt-0.5 text-[12px] font-medium text-glacier-ink">{selectedMethod.paymentName}</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5 border-b border-ink/10 bg-raised/55 px-5 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[12px] font-semibold text-glacier-ink">{t('summary.total')}</span>
              <span
                data-testid="checkout-total"
                className="font-mono text-[24px] leading-none font-semibold tracking-[-0.02em] text-ink tabular whitespace-nowrap [word-spacing:-0.3em]"
              >
                Rp {formatIdr(totalIdr)}
              </span>
            </div>
            <p className="font-mono text-[11.5px] text-glacier-ink tabular">
              {t('summary.eta')}: {estimatedShipDate}
            </p>
          </div>

          <div className="flex flex-col gap-3 px-5 py-4">
            {errorMsg && <FormMessage kind="error">{errorMsg}</FormMessage>}

            <Button
              type="submit"
              variant="primary"
              tone="glacier"
              size="lg"
              loading={submitting}
              disabled={!canSubmit}
              className="w-full"
            >
              {submitting ? t('summary.submitting') : t('summary.submit')}
            </Button>
          </div>
        </aside>
      </div>
    </form>
  );
}

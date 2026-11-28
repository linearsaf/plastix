'use client';

import type { Destination, ShippingService } from '@plastix/core';
import type { PaymentMethod } from '@plastix/duitku';
import { AlertTriangle, Box, Check, CreditCard, LoaderCircle, MapPin, Plus, Truck } from 'lucide-react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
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
          data-squircle={24}
          className="sq-card flex flex-col items-center gap-4 border border-line bg-raised p-10 text-center"
        >
          <AlertTriangle className="size-8 text-fail" aria-hidden="true" />
          <h1 className="text-[22px] font-bold text-ink">{t('blockedTitle')}</h1>
          <p className="max-w-md text-[14.5px] text-ink-soft">{t('blockedBody')}</p>
          <Button variant="primary" size="lg" href="/keranjang">
            {t('backToCart')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-8 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="display text-[30px] leading-tight text-ink sm:text-[40px]">{t('title')}</h1>
          <p className="mt-1.5 text-[15px] text-ink-soft">{t('lede')}</p>
        </div>
        <Link
          href="/keranjang"
          className="text-[14px] font-semibold text-glacier-ink underline decoration-glacier-deep underline-offset-4 hover:text-ink"
        >
          {t('backToCart')}
        </Link>
      </div>

      {!checkoutAllowed && (
        <div
          role="alert"
          data-squircle={14}
          className="flex items-center gap-3 rounded-[14px] border border-fail/30 bg-fail/5 px-4 py-3 text-[14px] font-medium text-fail"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('softLaunchBanner')}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          {/* 1. Shipping address */}
          <section
            data-squircle={20}
            className="sq-card flex flex-col gap-4 border border-line bg-raised p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <MapPin className="size-5 text-glacier-ink" aria-hidden="true" />
                <h2 className="text-[18px] font-bold text-ink">{t('address.title')}</h2>
              </div>
              {savedAddresses.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setAddressMode((m) => (m === 'saved' ? 'new' : 'saved'))}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {addressMode === 'saved' ? t('address.new') : t('address.useSaved')}
                </Button>
              )}
            </div>

            {addressMode === 'saved' && savedAddresses.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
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
                        'flex flex-col gap-1 rounded-[14px] border p-4 text-left transition',
                        selected
                          ? 'border-ink bg-glacier-top ring-1 ring-ink'
                          : 'border-line bg-paper hover:border-glacier-deep',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-bold text-ink">
                          {addr.label} · {addr.recipientName}
                        </span>
                        {selected && <Check className="size-4 text-ok" aria-hidden="true" />}
                      </div>
                      <span className="font-mono text-[12.5px] text-ink-soft">{addr.phone}</span>
                      <span className="text-[13px] text-ink-soft">
                        {addr.street}, {addr.districtName}, {addr.cityName}, {addr.provinceName}{' '}
                        {addr.postalCode ?? ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <span>{t('address.label')}</span>
                  <input
                    type="text"
                    value={form.label}
                    onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                    required
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <span>{t('address.recipientName')}</span>
                  <input
                    type="text"
                    value={form.recipientName}
                    onChange={(e) => setForm((f) => ({ ...f, recipientName: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                    required
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <span>{t('address.phone')}</span>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                    required
                  />
                </label>

                <div className="relative flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <label htmlFor="checkout-dest-search">{t('address.destinationSearch')}</label>
                  <input
                    id="checkout-dest-search"
                    type="text"
                    value={destQuery}
                    onChange={(e) => {
                      setDestQuery(e.target.value);
                      if (form.destinationId) {
                        setForm((f) => ({ ...f, destinationId: '' }));
                      }
                    }}
                    placeholder={t('address.destinationPlaceholder')}
                    autoComplete="off"
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                  />
                  {destLoading && <span className="text-[12px] text-ink-soft">{t('address.searching')}</span>}
                  {destResults.length > 0 && (
                    <div
                      role="listbox"
                      aria-label={t('address.destinationSearch')}
                      className="mt-1 flex max-h-48 flex-col overflow-y-auto rounded-[10px] border border-line-strong bg-raised shadow-pop"
                    >
                      {destResults.map((dest) => (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => selectDestination(dest)}
                          className="border-b border-line px-3 py-2 text-left text-[13.5px] text-ink last:border-b-0 hover:bg-glacier"
                        >
                          {dest.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink sm:col-span-2">
                  <span>{t('address.street')}</span>
                  <input
                    type="text"
                    value={form.street}
                    onChange={(e) => setForm((f) => ({ ...f, street: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                    required
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <span>{t('address.districtName')}</span>
                  <input
                    type="text"
                    value={form.districtName}
                    onChange={(e) => setForm((f) => ({ ...f, districtName: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                    required
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <span>{t('address.cityName')}</span>
                  <input
                    type="text"
                    value={form.cityName}
                    onChange={(e) => setForm((f) => ({ ...f, cityName: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                    required
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <span>{t('address.provinceName')}</span>
                  <input
                    type="text"
                    value={form.provinceName}
                    onChange={(e) => setForm((f) => ({ ...f, provinceName: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                    required
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink">
                  <span>{t('address.postalCode')}</span>
                  <input
                    type="text"
                    value={form.postalCode}
                    onChange={(e) => setForm((f) => ({ ...f, postalCode: e.target.value }))}
                    className="h-10 rounded-[10px] border border-line-strong bg-paper px-3 text-[14px] text-ink focus:border-ink focus:outline-none"
                  />
                </label>

                <label className="flex items-center gap-2 text-[13.5px] text-ink sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={form.saveAddress}
                    onChange={(e) => setForm((f) => ({ ...f, saveAddress: e.target.checked }))}
                    className="size-4 accent-ink"
                  />
                  <span>{t('address.saveAddress')}</span>
                </label>

                {!form.destinationId && (
                  <p className="text-[12.5px] text-ink-soft sm:col-span-2">{t('address.noDestination')}</p>
                )}
              </div>
            )}
          </section>

          {/* 2. J&T shipping services */}
          <section
            data-squircle={20}
            className="sq-card flex flex-col gap-4 border border-line bg-raised p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Truck className="size-5 text-glacier-ink" aria-hidden="true" />
                <h2 className="text-[18px] font-bold text-ink">{t('shipping.title')}</h2>
              </div>
              {parcel && (
                <span className="font-mono text-[12px] text-ink-soft">
                  {t('shipping.parcelNote', {
                    actual: parcel.actualWeightG,
                    billable: parcel.billableWeightGrams,
                  })}
                </span>
              )}
            </div>

            {!activeDestinationId ? (
              <p className="text-[14px] text-ink-soft">{t('shipping.empty')}</p>
            ) : ratesLoading ? (
              <div className="flex items-center gap-2 text-[14px] text-ink-soft">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                <span>{t('shipping.loading')}</span>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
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
                        'flex items-center justify-between gap-3 rounded-[14px] border p-4 text-left transition',
                        selected
                          ? 'border-ink bg-glacier-top ring-1 ring-ink'
                          : 'border-line bg-paper hover:border-glacier-deep',
                      )}
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[14px] font-bold text-ink">
                          {svc.description} ({svc.service})
                        </span>
                        <span className="text-[12.5px] text-ink-soft">
                          {t('shipping.etd', { etd: svc.etd })}
                        </span>
                      </div>
                      <span className="font-mono text-[14px] font-bold text-ink">
                        Rp {formatIdr(svc.costIdr)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Payment methods */}
          <section
            data-squircle={20}
            className="sq-card flex flex-col gap-4 border border-line bg-raised p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <CreditCard className="size-5 text-glacier-ink" aria-hidden="true" />
                <h2 className="text-[18px] font-bold text-ink">{t('payment.title')}</h2>
              </div>
              {methodsSimulator && (
                <span
                  data-squircle={8}
                  className="sq-badge border border-line bg-glacier px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-glacier-ink"
                >
                  {t('payment.simulatorBadge')}
                </span>
              )}
            </div>

            {methodsLoading && methods.length === 0 ? (
              <div className="flex items-center gap-2 text-[14px] text-ink-soft">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                <span>{t('payment.loading')}</span>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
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
                        'flex items-center justify-between gap-3 rounded-[14px] border p-4 text-left transition',
                        selected
                          ? 'border-ink bg-glacier-top ring-1 ring-ink'
                          : 'border-line bg-paper hover:border-glacier-deep',
                      )}
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-[14px] font-bold text-ink">{method.paymentName}</span>
                        <span className="font-mono text-[12px] text-ink-soft">
                          {method.totalFee > 0
                            ? t('payment.fee', { fee: `Rp ${formatIdr(method.totalFee)}` })
                            : t('payment.freeFee')}
                        </span>
                      </div>
                      {selected && <Check className="size-4 shrink-0 text-ok" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Customer notes */}
          <section
            data-squircle={20}
            className="sq-card flex flex-col gap-2.5 border border-line bg-raised p-5 sm:p-6"
          >
            <label htmlFor="checkout-notes" className="text-[15px] font-bold text-ink">
              {t('notes.label')}
            </label>
            <textarea
              id="checkout-notes"
              rows={2}
              maxLength={500}
              value={customerNotes}
              onChange={(e) => setCustomerNotes(e.target.value)}
              placeholder={t('notes.placeholder')}
              className="rounded-[10px] border border-line-strong bg-paper px-3 py-2 text-[14px] text-ink focus:border-ink focus:outline-none"
            />
          </section>
        </div>

        {/* Summary panel */}
        <aside
          data-squircle={20}
          className="sq-card flex flex-col gap-4 border border-line bg-glacier p-5 lg:sticky lg:top-20"
        >
          <div className="flex items-baseline justify-between border-b border-line pb-3">
            <h2 className="text-[18px] font-bold text-ink">{t('summary.title')}</h2>
            <span className="font-mono text-[12.5px] text-glacier-ink">
              {t('summary.items', { count: cart.itemCount })}
            </span>
          </div>

          <ul className="flex flex-col gap-3">
            {cart.items.map((item) => {
              const title = locale === 'en' && item.titleEn ? item.titleEn : item.title;
              return (
                <li key={item.id} className="flex items-center gap-3">
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-[10px] border border-line bg-paper">
                    {item.thumbnailKey ? (
                      <Image
                        src={catalogMediaUrl(item.thumbnailKey)}
                        alt={title}
                        fill
                        sizes="48px"
                        unoptimized
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-ink-muted">
                        <Box className="size-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold text-ink">{title}</p>
                    <p className="text-[12px] text-glacier-ink">
                      {item.quantity}x · {item.materialName} · {item.presetName}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[13.5px] font-semibold text-ink">
                    Rp {formatIdr(item.linePriceIdr)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-col gap-2 border-t border-line pt-3 text-[14px]">
            <div className="flex justify-between text-ink-soft">
              <span>{t('summary.subtotal')}</span>
              <span className="font-mono text-ink">Rp {formatIdr(cart.subtotalIdr)}</span>
            </div>
            <div className="flex justify-between text-ink-soft">
              <span>
                {t('summary.shipping')}
                {selectedService ? ` (${selectedService.service})` : ''}
              </span>
              <span className="font-mono text-ink">Rp {formatIdr(shippingCostIdr)}</span>
            </div>
            {selectedMethod && (
              <div className="flex justify-between text-[12.5px] text-glacier-ink">
                <span>{selectedMethod.paymentName}</span>
              </div>
            )}
            <div className="mt-1 flex items-baseline justify-between border-t border-line pt-3">
              <span className="text-[15px] font-bold text-ink">{t('summary.total')}</span>
              <span data-testid="checkout-total" className="font-mono text-[22px] font-extrabold text-ink">
                Rp {formatIdr(totalIdr)}
              </span>
            </div>
          </div>

          <p className="font-mono text-[12px] text-glacier-ink">
            {t('summary.eta')}: {estimatedShipDate}
          </p>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-[10px] border border-fail/30 bg-raised px-3 py-2 text-[13px] font-medium text-fail"
            >
              {errorMsg}
            </p>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={!canSubmit}
            className="w-full"
          >
            {submitting ? t('summary.submitting') : t('summary.submit')}
          </Button>
        </aside>
      </div>
    </form>
  );
}

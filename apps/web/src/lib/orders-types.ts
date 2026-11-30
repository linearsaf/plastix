import type { OrderStatus } from '@plastix/core';

export interface ShippingAddressSnapshot {
  label?: string | null;
  recipientName: string;
  phone: string;
  street: string;
  destinationId: string;
  provinceName: string;
  cityName: string;
  districtName: string;
  subdistrictName?: string | null;
  postalCode?: string | null;
}

export interface SerializedAddress {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  street: string;
  destinationId: string;
  provinceName: string;
  cityName: string;
  districtName: string;
  subdistrictName: string | null;
  postalCode: string | null;
  isDefault: boolean;
}

export interface SerializedOrderItem {
  id: string;
  itemType: 'UPLOAD_PRINT' | 'LIBRARY_PRINT' | 'DIGITAL';
  title: string;
  quantity: number;
  estimatedWeightG: number;
  estimatedTimeSeconds: number;
  lockedUnitPriceIdr: number;
  lockedLineTotalIdr: number;
  pricingSnapshotJson: {
    materialCode?: string;
    materialName?: string;
    presetCode?: string;
    presetName?: string;
    filamentName?: string | null;
    provisional?: boolean;
  } | null;
}

export interface SerializedPayment {
  id: string;
  gateway: string;
  gatewayRef: string | null;
  paymentMethod: string | null;
  amountIdr: number;
  status: string;
  paymentUrl: string | null;
  qrString: string | null;
  vaNumber: string | null;
  expiresAt: string;
  paidAt: string | null;
}

export interface SerializedShipment {
  id: string;
  courier: string;
  serviceCode: string | null;
  weightGrams: number;
  volumetricWeightGrams: number;
  shippingCostIdr: number;
  awbNumber: string | null;
  status: string;
  /** The courier's last reported status line; null until the first tracking check. */
  trackingStatus: string | null;
}

export interface SerializedCustomerOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalIdr: number;
  shippingCostIdr: number;
  totalIdr: number;
  shippingAddressSnapshotJson: ShippingAddressSnapshot;
  estimatedCompletionAt: string | null;
  paymentExpiresAt: string;
  customerNotes: string | null;
  paidAt: string | null;
  createdAt: string;
  items: SerializedOrderItem[];
  payment: SerializedPayment | null;
  shipment: SerializedShipment | null;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

/** Normalizes server DB Date values into plain ISO strings safe to pass into Client Components. */
export function serializeCustomerOrder(raw: {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalIdr: number;
  shippingCostIdr: number;
  totalIdr: number;
  shippingAddressSnapshotJson: unknown;
  estimatedCompletionAt: Date | string | null;
  paymentExpiresAt: Date | string;
  customerNotes: string | null;
  paidAt: Date | string | null;
  createdAt: Date | string;
  items: ReadonlyArray<{
    id: string;
    itemType: 'UPLOAD_PRINT' | 'LIBRARY_PRINT' | 'DIGITAL';
    title: string;
    quantity: number;
    estimatedWeightG: number;
    estimatedTimeSeconds: number;
    lockedUnitPriceIdr: number;
    lockedLineTotalIdr: number;
    pricingSnapshotJson: unknown;
  }>;
  payment: {
    id: string;
    gateway: string;
    gatewayRef: string | null;
    paymentMethod: string | null;
    amountIdr: number;
    status: string;
    paymentUrl: string | null;
    qrString: string | null;
    vaNumber: string | null;
    expiresAt: Date | string | null;
    paidAt: Date | string | null;
  } | null;
  shipment: {
    id: string;
    courier: string;
    serviceCode: string | null;
    weightGrams: number;
    volumetricWeightGrams: number;
    shippingCostIdr: number;
    awbNumber: string | null;
    status: string;
    trackingStatus?: string | null | undefined;
  } | null;
}): SerializedCustomerOrder {
  return {
    id: raw.id,
    orderNumber: raw.orderNumber,
    status: raw.status,
    subtotalIdr: raw.subtotalIdr,
    shippingCostIdr: raw.shippingCostIdr,
    totalIdr: raw.totalIdr,
    shippingAddressSnapshotJson: raw.shippingAddressSnapshotJson as ShippingAddressSnapshot,
    estimatedCompletionAt: toIso(raw.estimatedCompletionAt),
    paymentExpiresAt: toIso(raw.paymentExpiresAt) ?? new Date().toISOString(),
    customerNotes: raw.customerNotes,
    paidAt: toIso(raw.paidAt),
    createdAt: toIso(raw.createdAt) ?? new Date().toISOString(),
    items: raw.items.map((item) => ({
      id: item.id,
      itemType: item.itemType,
      title: item.title,
      quantity: item.quantity,
      estimatedWeightG: item.estimatedWeightG,
      estimatedTimeSeconds: item.estimatedTimeSeconds,
      lockedUnitPriceIdr: item.lockedUnitPriceIdr,
      lockedLineTotalIdr: item.lockedLineTotalIdr,
      pricingSnapshotJson: (item.pricingSnapshotJson ?? null) as SerializedOrderItem['pricingSnapshotJson'],
    })),
    payment: raw.payment
      ? {
          id: raw.payment.id,
          gateway: raw.payment.gateway,
          gatewayRef: raw.payment.gatewayRef,
          paymentMethod: raw.payment.paymentMethod,
          amountIdr: raw.payment.amountIdr,
          status: raw.payment.status,
          paymentUrl: raw.payment.paymentUrl,
          qrString: raw.payment.qrString,
          vaNumber: raw.payment.vaNumber,
          expiresAt: toIso(raw.payment.expiresAt) ?? new Date().toISOString(),
          paidAt: toIso(raw.payment.paidAt),
        }
      : null,
    shipment: raw.shipment
      ? {
          id: raw.shipment.id,
          courier: raw.shipment.courier,
          serviceCode: raw.shipment.serviceCode,
          weightGrams: raw.shipment.weightGrams,
          volumetricWeightGrams: raw.shipment.volumetricWeightGrams,
          shippingCostIdr: raw.shipment.shippingCostIdr,
          awbNumber: raw.shipment.awbNumber,
          status: raw.shipment.status,
          trackingStatus: raw.shipment.trackingStatus ?? null,
        }
      : null,
  };
}

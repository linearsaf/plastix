import { formatDuitkuDatetime, sign } from './signature.ts';

const BASE = {
  sandbox: 'https://sandbox.duitku.com/webapi/api/merchant/',
  production: 'https://passport.duitku.com/webapi/api/merchant/',
} as const;

export class InquiryAmountMismatchError extends Error {
  constructor(paymentAmount: number, itemsTotal: number) {
    super(`paymentAmount ${paymentAmount} must equal the itemDetails total ${itemsTotal}`);
  }
}

export class DuitkuHttpError extends Error {
  readonly status: number;
  readonly body: string;
  constructor(status: number, body: string) {
    super(`Duitku answered HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

export type PaymentMethod = {
  paymentMethod: string;
  paymentName: string;
  paymentImage: string;
  totalFee: number;
};

export type InquiryInput = {
  merchantOrderId: string;
  paymentAmount: number;
  paymentMethod: string;
  productDetails: string;
  email: string;
  customerVaName: string;
  itemDetails: Array<{ name: string; price: number; quantity: number }>;
  callbackUrl: string;
  returnUrl: string;
  /** menit */
  expiryPeriod: number;
};

export type InquiryResponse = {
  reference: string;
  paymentUrl: string;
  vaNumber: string | null;
  qrString: string | null;
  amount: number;
  statusCode: string;
};

export type TransactionStatus = {
  merchantOrderId: string;
  reference: string;
  amount: number;
  fee: number;
  statusCode: '00' | '01' | '02';
  statusMessage: string;
};

export type DuitkuClientConfig = {
  env: 'sandbox' | 'production';
  merchantCode: string;
  apiKey: string;
  fetch?: typeof fetch;
};

export class DuitkuClient {
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;

  private readonly cfg: DuitkuClientConfig;

  constructor(cfg: DuitkuClientConfig) {
    this.cfg = cfg;
    this.base = BASE[cfg.env];
    this.fetchImpl = cfg.fetch ?? fetch;
  }

  private async post<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const res = await this.fetchImpl(new URL(path, this.base).href, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new DuitkuHttpError(res.status, text);
    return JSON.parse(text) as T;
  }

  async getPaymentMethods(amount: number, at: Date = new Date()): Promise<PaymentMethod[]> {
    const datetime = formatDuitkuDatetime(at);
    const r = await this.post<{ paymentFee?: Array<Record<string, string>> }>(
      'paymentmethod/getpaymentmethod',
      {
        merchantcode: this.cfg.merchantCode,
        amount,
        datetime,
        signature: sign.paymentMethods(this.cfg.merchantCode, amount, datetime, this.cfg.apiKey),
      },
    );
    return (r.paymentFee ?? []).map((m) => ({
      paymentMethod: m.paymentMethod ?? '',
      paymentName: m.paymentName ?? '',
      paymentImage: m.paymentImage ?? '',
      totalFee: Number(m.totalFee ?? 0),
    }));
  }

  async createInquiry(input: InquiryInput): Promise<InquiryResponse> {
    const itemsTotal = input.itemDetails.reduce((sum, i) => sum + i.price * i.quantity, 0);
    if (itemsTotal !== input.paymentAmount)
      throw new InquiryAmountMismatchError(input.paymentAmount, itemsTotal);
    const r = await this.post<Record<string, string>>('v2/inquiry', {
      merchantCode: this.cfg.merchantCode,
      ...input,
      signature: sign.inquiry(
        this.cfg.merchantCode,
        input.merchantOrderId,
        input.paymentAmount,
        this.cfg.apiKey,
      ),
    });
    return {
      reference: r.reference ?? '',
      paymentUrl: r.paymentUrl ?? '',
      vaNumber: r.vaNumber ? r.vaNumber : null,
      qrString: r.qrString ? r.qrString : null,
      amount: Number(r.amount),
      statusCode: r.statusCode ?? '',
    };
  }

  /** Panggil sekali per callback; Duitku bisa memblokir sekitar satu jam jika dipanggil berulang. */
  async checkStatus(merchantOrderId: string): Promise<TransactionStatus> {
    const r = await this.post<Record<string, string>>('transactionStatus', {
      merchantCode: this.cfg.merchantCode,
      merchantOrderId,
      signature: sign.status(this.cfg.merchantCode, merchantOrderId, this.cfg.apiKey),
    });
    return {
      merchantOrderId: r.merchantOrderId ?? merchantOrderId,
      reference: r.reference ?? '',
      amount: Number(r.amount),
      fee: Number(r.fee),
      statusCode: r.statusCode as TransactionStatus['statusCode'],
      statusMessage: r.statusMessage ?? '',
    };
  }
}

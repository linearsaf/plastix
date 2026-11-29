import {
  DuitkuClient,
  type InquiryInput,
  type InquiryResponse,
  type PaymentMethod,
  type TransactionStatus,
} from '@plastix/duitku';
import { duitkuEnv, loadEnv } from '@plastix/env';
import { devSimulatorsAllowed } from './dev-simulators.ts';

const DEV_MERCHANT_CODE = 'DS_DEV_PLASTIX';
const DEV_API_KEY = 'dev-duitku-sandbox-key-32chars!!';
const simulatedAmounts = new Map<string, number>();

export interface DuitkuRuntime {
  isSimulator: boolean;
  envName: 'sandbox' | 'production';
  merchantCode: string;
  apiKey: string;
  allowLocalWebhook: boolean;
  getPaymentMethods(amount: number): Promise<PaymentMethod[]>;
  createInquiry(input: InquiryInput): Promise<InquiryResponse>;
  checkStatus(merchantOrderId: string): Promise<TransactionStatus>;
}

const DEV_METHODS: PaymentMethod[] = [
  {
    paymentMethod: 'SP',
    paymentName: 'QRIS (ShopeePay / All E-Wallets)',
    paymentImage: '',
    totalFee: 0,
  },
  {
    paymentMethod: 'BC',
    paymentName: 'BCA Virtual Account',
    paymentImage: '',
    totalFee: 0,
  },
  {
    paymentMethod: 'OV',
    paymentName: 'OVO',
    paymentImage: '',
    totalFee: 0,
  },
];

export function getDuitkuRuntime(env: Record<string, string | undefined> = process.env): DuitkuRuntime {
  if (env.DUITKU_API_KEY && env.DUITKU_MERCHANT_CODE) {
    const cfg = loadEnv(duitkuEnv, env);
    const client = new DuitkuClient({
      env: cfg.DUITKU_ENV,
      merchantCode: cfg.DUITKU_MERCHANT_CODE,
      apiKey: cfg.DUITKU_API_KEY,
    });
    return {
      isSimulator: false,
      envName: cfg.DUITKU_ENV,
      merchantCode: cfg.DUITKU_MERCHANT_CODE,
      apiKey: cfg.DUITKU_API_KEY,
      allowLocalWebhook: cfg.DUITKU_WEBHOOK_ALLOW_LOCAL,
      getPaymentMethods: (amount) => client.getPaymentMethods(amount),
      createInquiry: (input) => client.createInquiry(input),
      checkStatus: (orderId) => client.checkStatus(orderId),
    };
  }

  if (!devSimulatorsAllowed(env)) {
    loadEnv(duitkuEnv, env);
  }

  return {
    isSimulator: true,
    envName: 'sandbox',
    merchantCode: DEV_MERCHANT_CODE,
    apiKey: DEV_API_KEY,
    allowLocalWebhook: true,
    async getPaymentMethods() {
      return DEV_METHODS;
    },
    async createInquiry(input) {
      const itemsTotal = input.itemDetails.reduce((s, i) => s + i.price * i.quantity, 0);
      if (itemsTotal !== input.paymentAmount) {
        throw new Error(`paymentAmount ${input.paymentAmount} !== itemsTotal ${itemsTotal}`);
      }
      simulatedAmounts.set(input.merchantOrderId, input.paymentAmount);
      const digits = input.merchantOrderId.replace(/\D/g, '').slice(-8).padStart(8, '0');
      const isQris = input.paymentMethod === 'SP' || input.paymentMethod.startsWith('SQ');
      const isVa =
        input.paymentMethod === 'BC' || input.paymentMethod === 'BR' || input.paymentMethod === 'M2';
      return {
        reference: `DEV-${input.merchantOrderId}`,
        paymentUrl: input.returnUrl,
        vaNumber: isVa ? `70014${digits}` : null,
        qrString: isQris
          ? `00020101021226620014ID.CO.PLASTIX.WWW0215${input.merchantOrderId}540${input.paymentAmount}6304ABCD`
          : null,
        amount: input.paymentAmount,
        statusCode: '00',
      };
    },
    async checkStatus(merchantOrderId) {
      return {
        merchantOrderId,
        reference: `DEV-${merchantOrderId}`,
        amount: simulatedAmounts.get(merchantOrderId) ?? 0,
        fee: 0,
        statusCode: '00',
        statusMessage: 'SUCCESS',
      };
    },
  };
}

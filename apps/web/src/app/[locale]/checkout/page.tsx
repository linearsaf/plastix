import { CheckoutFlow } from '@/components/checkout/checkout-flow.tsx';
import { getDb, requireSession } from '@/lib/auth/server.ts';
import type { SerializedAddress } from '@/lib/orders-types.ts';
import { type PageProps, pageLocale, privatePageMetadata } from '@/lib/page-params.ts';
import { getCartSnapshot } from '@/lib/server/cart.ts';
import { estimateCatalogShipDate } from '@/lib/server/eta.ts';
import { isCheckoutAllowedForEmail } from '@/lib/server/orders.ts';
import { listUserAddresses } from '@/lib/server/shipping.ts';

export const generateMetadata = ({ params }: PageProps) => privatePageMetadata(params, 'checkout.title');

export default async function CheckoutPage({ params }: PageProps) {
  await pageLocale(params);
  const session = await requireSession('/checkout', { verified: true });
  const db = getDb();

  const [cart, rawAddresses, checkoutAllowed] = await Promise.all([
    getCartSnapshot(db, session.user.id),
    listUserAddresses(db, session.user.id),
    isCheckoutAllowedForEmail(db, session.user.email),
  ]);

  const totalPrintSeconds = cart.items.reduce((sum, item) => sum + item.printTimeSeconds * item.quantity, 0);
  const estimatedShipDate = await estimateCatalogShipDate(db, totalPrintSeconds);

  const savedAddresses: SerializedAddress[] = rawAddresses.map((a) => ({
    id: a.id,
    label: a.label,
    recipientName: a.recipientName,
    phone: a.phone,
    street: a.street,
    destinationId: a.destinationId,
    provinceName: a.provinceName,
    cityName: a.cityName,
    districtName: a.districtName,
    subdistrictName: a.subdistrictName,
    postalCode: a.postalCode,
    isDefault: a.isDefault,
  }));

  return (
    <main id="main" className="pb-16">
      <CheckoutFlow
        cart={cart}
        savedAddresses={savedAddresses}
        checkoutAllowed={checkoutAllowed}
        estimatedShipDate={estimatedShipDate}
      />
    </main>
  );
}

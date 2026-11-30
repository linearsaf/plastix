import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['id', 'en'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
  // `/` is always English (the brand copy is English); Indonesian lives at `/id`, chosen by hand.
  localeDetection: false,
  // Internal names are the Indonesian paths; English gets its own words (Q22).
  pathnames: {
    '/': '/',
    '/library': '/library',
    '/library/[slug]': '/library/[slug]',
    '/unggah': { id: '/unggah', en: '/upload' },
    '/lacak': { id: '/lacak', en: '/track' },
    '/cara-kerja': { id: '/cara-kerja', en: '/how-it-works' },
    '/keranjang': { id: '/keranjang', en: '/cart' },
    '/checkout': '/checkout',
    '/pesanan/[orderNumber]': { id: '/pesanan/[orderNumber]', en: '/orders/[orderNumber]' },
    '/kebijakan': { id: '/kebijakan', en: '/policies' },
    '/masuk': { id: '/masuk', en: '/sign-in' },
    '/daftar': { id: '/daftar', en: '/sign-up' },
    '/lupa-sandi': { id: '/lupa-sandi', en: '/forgot-password' },
    '/atur-ulang-sandi': { id: '/atur-ulang-sandi', en: '/reset-password' },
    '/verifikasi-email': { id: '/verifikasi-email', en: '/verify-email' },
    '/akun': { id: '/akun', en: '/account' },
    '/hapus-akun': { id: '/hapus-akun', en: '/delete-account' },
    '/admin': '/admin',
    '/admin/catalog': '/admin/catalog',
    '/admin/orders': '/admin/orders',
    '/admin/orders/[orderNumber]': '/admin/orders/[orderNumber]',
    '/admin/production': '/admin/production',
    '/admin/reviews': '/admin/reviews',
    '/admin/printers': '/admin/printers',
    '/admin/materials': '/admin/materials',
    '/admin/pricing': '/admin/pricing',
    '/admin/reports': '/admin/reports',
    '/dev/primitives': '/dev/primitives',
  },
});

export type AppPathname = keyof typeof routing.pathnames;
export type StaticPathname = Exclude<
  AppPathname,
  '/library/[slug]' | '/pesanan/[orderNumber]' | '/admin/orders/[orderNumber]'
>;

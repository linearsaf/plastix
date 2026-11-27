import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['id', 'en'],
  defaultLocale: 'id',
  localePrefix: 'as-needed',
  // `/` is always Indonesian: many Indonesian phones run an English OS. English lives at `/en`.
  localeDetection: false,
});

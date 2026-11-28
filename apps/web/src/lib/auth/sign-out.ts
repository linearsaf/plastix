import { getPathname } from '@/i18n/navigation.ts';
import { hardNavigate } from '@/lib/hard-navigate.ts';
import type { Locale } from '@/lib/page-params.ts';
import { authClient } from './client.ts';

/** Sign out, then a full load of the home page in the same language. */
export async function signOutAndGoHome(locale: string): Promise<void> {
  await authClient.signOut();
  hardNavigate(getPathname({ locale: locale as Locale, href: '/' }));
}

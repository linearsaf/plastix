import { cartItems, carts, modelFiles, user } from '@plastix/db';
import { dockerAvailable, startMigratedDb } from '@plastix/db/testing';
import type { Mailer, MailMessage } from '@plastix/mail';
import { eq } from 'drizzle-orm';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Auth, createAuth } from './create-auth.ts';
import { createAuthFromEnv } from './from-env.ts';
import { createOwner } from './scripts/create-owner.ts';
import { createValkeyStorage } from './valkey-storage.ts';

const BASE = 'http://localhost:3000';

class FakeMailer implements Mailer {
  sent: MailMessage[] = [];
  async send(message: MailMessage) {
    this.sent.push(message);
  }
  lastUrl(to: string): string {
    const msg = [...this.sent].reverse().find((m) => m.to === to);
    const url = msg?.text.match(/https?:\/\/\S+/)?.[0];
    if (!url) throw new Error(`no link mailed to ${to}`);
    return url;
  }
}

describe.skipIf(!dockerAvailable)('auth', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let valkey: StartedTestContainer;
  let auth: Auth;
  const mailer = new FakeMailer();
  let ip = 0;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    valkey = await new GenericContainer('valkey/valkey:9-alpine').withExposedPorts(6379).start();
    auth = createAuth({
      db: ctx.db,
      mailer,
      secondaryStorage: createValkeyStorage(`redis://${valkey.getHost()}:${valkey.getMappedPort(6379)}`),
      secret: 'a3f9c1d27e8b4a60b5d2e9f17c3a8b04a3f9c1d27e8b4a60',
      baseURL: BASE,
      rateLimit: { enabled: true },
    });
  }, 180_000);
  afterAll(async () => {
    await ctx?.stop();
    await valkey?.stop();
  });
  beforeEach(() => {
    ip += 1; // every test is its own client for the rate limiter
  });

  async function call(path: string, init: { body?: unknown; cookie?: string; method?: string } = {}) {
    const res = await auth.handler(
      new Request(path.startsWith('http') ? path : `${BASE}/api/auth${path}`, {
        method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
        headers: {
          'content-type': 'application/json',
          origin: BASE,
          'x-forwarded-for': `10.0.0.${ip}`,
          ...(init.cookie && { cookie: init.cookie }),
        },
        ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
        redirect: 'manual',
      }),
    );
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .filter((c) => !c?.endsWith('='))
      .join('; ');
    const text = await res.text();
    return {
      status: res.status,
      json: text ? JSON.parse(text) : null,
      cookie,
      location: res.headers.get('location'),
    };
  }

  const signUp = (email: string, callbackURL = '/', cookie?: string) =>
    call('/sign-up/email', {
      body: { email, password: 'kata-sandi-panjang', name: 'Pelanggan', callbackURL },
      ...(cookie && { cookie }),
    });

  async function anonymousWithModelAndCart() {
    const anon = await call('/sign-in/anonymous', { body: {} });
    const anonId = anon.json.user.id as string;
    const [model] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: anonId,
        originalFilename: 'a.stl',
        sha256: 'a'.repeat(64),
        format: 'stl',
        sizeBytes: 1,
        storageKey: 'uploads/a.stl',
      })
      .returning();
    const [cart] = await ctx.db.insert(carts).values({ userId: anonId }).returning();
    await ctx.db
      .insert(cartItems)
      .values({ cartId: cart?.id ?? '', itemType: 'UPLOAD_PRINT', modelFileId: model?.id ?? '' });
    return { cookie: anon.cookie, anonId, modelId: model?.id ?? '' };
  }

  it('sign up mails a verification link in the locale of the page', async () => {
    const res = await signUp('baru@example.com', '/en/account');
    expect(res.status).toBe(200);
    const mail = mailer.sent.at(-1);
    expect(mail?.to).toBe('baru@example.com');
    expect(mail?.subject).toMatch(/verify/i);
    await signUp('baru-id@example.com', '/akun');
    expect(mailer.sent.at(-1)?.subject).toMatch(/verifikasi/i);
  });

  it('signs in before verification, and the verify link marks the email verified', async () => {
    await signUp('verif@example.com', '/akun');
    const signIn = await call('/sign-in/email', {
      body: { email: 'verif@example.com', password: 'kata-sandi-panjang' },
    });
    expect(signIn.status).toBe(200);
    expect(signIn.json.user.emailVerified).toBe(false);
    const verify = await call(mailer.lastUrl('verif@example.com'));
    expect([200, 302]).toContain(verify.status);
    const [row] = await ctx.db.select().from(user).where(eq(user.email, 'verif@example.com'));
    expect(row?.emailVerified).toBe(true);
  });

  it('an anonymous visitor who signs up keeps the model and the cart', async () => {
    const { cookie, anonId, modelId } = await anonymousWithModelAndCart();
    const res = await signUp('anon-baru@example.com', '/akun', cookie);
    expect(res.status).toBe(200);
    const newId = res.json.user.id as string;
    const [model] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, modelId));
    expect(model?.ownerId).toBe(newId);
    const [cart] = await ctx.db.select().from(carts).where(eq(carts.userId, newId));
    expect(
      await ctx.db
        .select()
        .from(cartItems)
        .where(eq(cartItems.cartId, cart?.id ?? '')),
    ).toHaveLength(1);
    expect(await ctx.db.select().from(user).where(eq(user.id, anonId))).toHaveLength(0);
  });

  it('an anonymous visitor who signs in to an existing account with its own cart gets both carts merged', async () => {
    const existing = await signUp('lama@example.com', '/akun');
    const existingId = existing.json.user.id as string;
    const [own] = await ctx.db.insert(carts).values({ userId: existingId }).returning();
    const [ownModel] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: existingId,
        originalFilename: 'b.stl',
        sha256: 'b'.repeat(64),
        format: 'stl',
        sizeBytes: 1,
        storageKey: 'uploads/b.stl',
      })
      .returning();
    await ctx.db
      .insert(cartItems)
      .values({ cartId: own?.id ?? '', itemType: 'UPLOAD_PRINT', modelFileId: ownModel?.id ?? '' });

    const { cookie, anonId, modelId } = await anonymousWithModelAndCart();
    const res = await call('/sign-in/email', {
      body: { email: 'lama@example.com', password: 'kata-sandi-panjang' },
      cookie,
    });
    expect(res.status).toBe(200);
    const [model] = await ctx.db.select().from(modelFiles).where(eq(modelFiles.id, modelId));
    expect(model?.ownerId).toBe(existingId);
    expect(await ctx.db.select().from(carts).where(eq(carts.userId, existingId))).toHaveLength(1);
    expect(
      await ctx.db
        .select()
        .from(cartItems)
        .where(eq(cartItems.cartId, own?.id ?? '')),
    ).toHaveLength(2);
    expect(await ctx.db.select().from(user).where(eq(user.id, anonId))).toHaveLength(0);
  });

  it('deduplicates identical cart lines by summing quantity when merging carts', async () => {
    const existing = await signUp('dedup@example.com', '/akun');
    const existingId = existing.json.user.id as string;
    const [own] = await ctx.db.insert(carts).values({ userId: existingId }).returning();
    const [sharedModel] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: existingId,
        originalFilename: 'shared.stl',
        sha256: 'c'.repeat(64),
        format: 'stl',
        sizeBytes: 10,
        storageKey: 'uploads/shared.stl',
      })
      .returning();
    await ctx.db.insert(cartItems).values({
      cartId: own?.id ?? '',
      itemType: 'UPLOAD_PRINT',
      modelFileId: sharedModel?.id ?? '',
      quantity: 2,
    });

    const anon = await call('/sign-in/anonymous', { body: {} });
    const anonId = anon.json.user.id as string;
    const [anonCart] = await ctx.db.insert(carts).values({ userId: anonId }).returning();
    await ctx.db.insert(cartItems).values({
      cartId: anonCart?.id ?? '',
      itemType: 'UPLOAD_PRINT',
      modelFileId: sharedModel?.id ?? '',
      quantity: 3,
    });

    const res = await call('/sign-in/email', {
      body: { email: 'dedup@example.com', password: 'kata-sandi-panjang' },
      cookie: anon.cookie,
    });
    expect(res.status).toBe(200);
    const merged = await ctx.db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, own?.id ?? ''));
    expect(merged).toHaveLength(1);
    expect(merged[0]?.quantity).toBe(5);
  });

  it('signing up an email that already exists fails without creating a second user', async () => {
    await signUp('dobel@example.com');
    const again = await signUp('dobel@example.com');
    expect(again.status).toBeGreaterThanOrEqual(400);
    expect(await ctx.db.select().from(user).where(eq(user.email, 'dobel@example.com'))).toHaveLength(1);
  });

  it('rejects passwords shorter than 10 characters', async () => {
    const res = await call('/sign-up/email', {
      body: { email: 'pendek@example.com', password: 'pendek12', name: 'P' },
    });
    expect(res.status).toBe(400);
  });

  it('mails a reset link and accepts the new password', async () => {
    await signUp('lupa@example.com', '/akun');
    const req = await call('/request-password-reset', {
      body: { email: 'lupa@example.com', redirectTo: '/en/reset-password' },
    });
    expect(req.status).toBe(200);
    expect(mailer.sent.at(-1)?.subject).toMatch(/reset/i);
    const link = new URL(mailer.lastUrl('lupa@example.com'));
    const redirect = await call(link.toString());
    const token = new URL(redirect.location ?? '', BASE).searchParams.get('token');
    expect(token).toBeTruthy();
    const reset = await call('/reset-password', { body: { token, newPassword: 'kata-sandi-baru-123' } });
    expect(reset.status).toBe(200);
    const signIn = await call('/sign-in/email', {
      body: { email: 'lupa@example.com', password: 'kata-sandi-baru-123' },
    });
    expect(signIn.status).toBe(200);
  });

  it('rate limits the sixth failed sign-in within a minute', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push(
        (await call('/sign-in/email', { body: { email: 'x@example.com', password: 'salah-salah-salah' } }))
          .status,
      );
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it('new accounts are customers', async () => {
    const res = await signUp('pelanggan@example.com');
    const [row] = await ctx.db.select().from(user).where(eq(user.id, res.json.user.id));
    expect(row?.role).toBe('customer');
  });

  describe('create-owner', () => {
    it('creates a verified owner, mails a reset link, and the owner can set a password', async () => {
      const result = await createOwner(auth, ctx.db, { email: 'saf@taktils.com', name: 'Saf' });
      expect(result.created).toBe(true);
      const [row] = await ctx.db.select().from(user).where(eq(user.email, 'saf@taktils.com'));
      expect(row).toMatchObject({ role: 'owner', emailVerified: true, isAnonymous: false });
      const mails = mailer.sent.filter((m) => m.to === 'saf@taktils.com');
      expect(mails).toHaveLength(1);
      expect(mails[0]?.subject).toBe('Atur ulang kata sandi Taktils');
      const redirect = await call(mailer.lastUrl('saf@taktils.com'));
      const token = new URL(redirect.location ?? '', BASE).searchParams.get('token');
      expect(
        (await call('/reset-password', { body: { token, newPassword: 'owner-sandi-baru-1' } })).status,
      ).toBe(200);
      const signIn = await call('/sign-in/email', {
        body: { email: 'saf@taktils.com', password: 'owner-sandi-baru-1' },
      });
      expect(signIn.status).toBe(200);
    });

    it('is idempotent and promotes an existing account', async () => {
      await signUp('calon-owner@example.com');
      const first = await createOwner(auth, ctx.db, { email: 'calon-owner@example.com', name: 'X' });
      const second = await createOwner(auth, ctx.db, { email: 'calon-owner@example.com', name: 'X' });
      expect([first.created, second.created]).toEqual([false, false]);
      expect(first.userId).toBe(second.userId);
      const rows = await ctx.db.select().from(user).where(eq(user.email, 'calon-owner@example.com'));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.role).toBe('owner');
    });
  });

  describe('instances built from the same env', () => {
    it('agree on tokens: a reset link issued by the CLI works on the web server', async () => {
      const env = {
        DATABASE_URL: ctx.connectionUri,
        VALKEY_URL: `redis://${valkey.getHost()}:${valkey.getMappedPort(6379)}`,
        BETTER_AUTH_SECRET: 'a3f9c1d27e8b4a60b5d2e9f17c3a8b04a3f9c1d27e8b4a60',
        BETTER_AUTH_URL: BASE,
        SMTP_HOST: 'localhost',
        SMTP_PORT: '1025',
        SMTP_SECURE: 'false',
        MAIL_FROM: 'Taktils <halo@taktils.com>',
      };
      const cli = createAuthFromEnv(env, { mailer });
      const web = createAuthFromEnv(env, { mailer });
      await createOwner(cli.auth, cli.db, { email: 'lintas@taktils.com', name: 'Lintas' });
      const link = mailer.lastUrl('lintas@taktils.com');
      const redirect = await web.auth.handler(new Request(link, { redirect: 'manual' }));
      const token = new URL(redirect.headers.get('location') ?? '', BASE).searchParams.get('token');
      expect(token).toBeTruthy();
      const reset = await web.auth.handler(
        new Request(`${BASE}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: BASE },
          body: JSON.stringify({ token, newPassword: 'lintas-sandi-baru-1' }),
        }),
      );
      expect(reset.status).toBe(200);
      await cli.close();
      await web.close();
    });
  });
});

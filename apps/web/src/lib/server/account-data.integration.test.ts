// @vitest-environment node
import {
  account,
  accountDeletionRequests,
  addresses,
  auditLogs,
  cartItems,
  carts,
  modelFiles,
  orders,
  session,
  user,
} from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AccountDataError,
  confirmAccountDeletion,
  deleteMyFiles,
  requestAccountDeletion,
} from './account-data.ts';
import { adminFixtures, CUSTOMER, RecordingMailer } from './admin/test-fixtures.ts';

describe.skipIf(!dockerAvailable)('self-service data deletion (M9-Q5)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;
  let seq = 0;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
  }, 180_000);

  afterAll(async () => ctx?.stop());

  /** A signed-in customer with one finished order, a spare upload in the cart, an address and a session. */
  async function customer() {
    seq += 1;
    const id = `del-u${seq}`;
    await ctx.db
      .insert(user)
      .values({ id, name: `Budi ${seq}`, email: `budi${seq}@example.test`, emailVerified: true });
    await ctx.db
      .insert(account)
      .values({ id: `acc-${seq}`, accountId: id, providerId: 'credential', userId: id, password: 'hash' });
    await ctx.db.insert(session).values({
      id: `ses-${seq}`,
      token: `tok-${seq}`,
      userId: id,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await ctx.db.insert(addresses).values({
      userId: id,
      recipientName: 'Budi',
      phone: '0812',
      street: 'Jl. Rahasia 1',
      destinationId: '1',
      provinceName: 'Jawa Timur',
      cityName: 'Tuban',
      districtName: 'Tuban',
    });
    const { order, model } = await fx.createPaidOrder();
    await ctx.db
      .update(orders)
      .set({
        userId: id,
        status: 'completed',
        shippingAddressSnapshotJson: {
          recipientName: 'Budi',
          phone: '0812',
          street: 'Jl. Rahasia 1',
          cityName: 'Tuban',
          provinceName: 'Jawa Timur',
          postalCode: '62311',
        },
        customerNotes: 'Bungkus rapi ya',
      })
      .where(eq(orders.id, order.id));
    await ctx.db.update(modelFiles).set({ ownerId: id }).where(eq(modelFiles.id, model.id));
    const spare = await fx.createUnpaidOrder();
    await ctx.db.delete(orders).where(eq(orders.id, spare.order.id));
    await ctx.db.update(modelFiles).set({ ownerId: id }).where(eq(modelFiles.id, spare.model.id));
    await ctx.db.insert(carts).values({ userId: id });
    const [cart] = await ctx.db.select().from(carts).where(eq(carts.userId, id));
    if (!cart) throw new Error('cart');
    await ctx.db
      .insert(cartItems)
      .values({ cartId: cart.id, itemType: 'UPLOAD_PRINT', modelFileId: spare.model.id });
    return {
      id,
      email: `budi${seq}@example.test`,
      orderedFile: model.id,
      spareFile: spare.model.id,
      orderId: order.id,
    };
  }

  const deps = (mailer: RecordingMailer | null = null, now = new Date()) => ({
    mailer,
    appUrl: 'http://localhost:3000',
    now,
    onFilesMarked: vi.fn(async () => {}),
    revokeSessions: vi.fn(async (_userId: string) => {}),
  });

  it('refuses while an order is still open', async () => {
    // The fixtures' own customer has a queued order.
    await fx.createPaidOrder();
    await expect(deleteMyFiles(ctx.db, CUSTOMER, deps())).rejects.toMatchObject({ code: 'active_orders' });
    await expect(requestAccountDeletion(ctx.db, CUSTOMER, deps())).rejects.toMatchObject({
      code: 'active_orders',
    });
  });

  it('marks every model file of the customer for immediate retention, including finished orders', async () => {
    const c = await customer();
    const d = deps(null, new Date('2026-12-01T00:00:00Z'));
    const result = await deleteMyFiles(ctx.db, c.id, d);
    expect(result.files).toBe(2);
    const files = await ctx.db.select().from(modelFiles).where(eq(modelFiles.ownerId, c.id));
    expect(files.every((f) => f.expiresAt?.toISOString() === '2026-12-01T00:00:00.000Z')).toBe(true);
    expect(await ctx.db.select().from(cartItems).where(eq(cartItems.modelFileId, c.spareFile))).toHaveLength(
      0,
    );
    expect(d.onFilesMarked).toHaveBeenCalledOnce();
    const [entry] = await ctx.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'account.files_deleted'));
    expect(entry).toMatchObject({ actorId: c.id, payloadJson: { files: 2 } });
  });

  it('emails a one-time link and stores only the token hash, replacing earlier requests', async () => {
    const c = await customer();
    const mailer = new RecordingMailer();
    await requestAccountDeletion(ctx.db, c.id, deps(mailer));
    await requestAccountDeletion(ctx.db, c.id, deps(mailer));
    const rows = await ctx.db
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.userId, c.id));
    expect(rows).toHaveLength(1);
    const token =
      new URL(mailer.sent.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? '').searchParams.get('token') ?? '';
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(rows[0]?.tokenHash).not.toContain(token);
    expect(mailer.sent.at(-1)?.text).toContain('/hapus-akun?token=');
    expect(mailer.sent.at(-1)?.to).toBe(c.email);
  });

  it('anonymises the account on confirmation and keeps the paid order without personal data', async () => {
    const c = await customer();
    const mailer = new RecordingMailer();
    await requestAccountDeletion(ctx.db, c.id, deps(mailer));
    const token =
      new URL(mailer.sent.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? '').searchParams.get('token') ?? '';

    const refused = deps();
    await expect(confirmAccountDeletion(ctx.db, 'salah', refused)).rejects.toMatchObject({
      code: 'invalid_token',
    });
    const d = deps();
    expect(refused.revokeSessions).not.toHaveBeenCalled();
    await confirmAccountDeletion(ctx.db, token, d);
    // Signed out everywhere, including the Valkey session cache.
    expect(d.revokeSessions).toHaveBeenCalledExactlyOnceWith(c.id);

    const [u] = await ctx.db.select().from(user).where(eq(user.id, c.id));
    expect(u).toMatchObject({
      name: 'Pelanggan terhapus',
      email: `deleted+${c.id}@invalid.taktils.com`,
      phone: null,
    });
    expect(u?.anonymizedAt).toBeInstanceOf(Date);
    for (const table of [session, account, addresses, carts] as const) {
      expect(await ctx.db.select().from(table).where(eq(table.userId, c.id))).toHaveLength(0);
    }
    const [o] = await ctx.db.select().from(orders).where(eq(orders.id, c.orderId));
    expect(o?.shippingAddressSnapshotJson).toEqual({ cityName: 'Tuban', provinceName: 'Jawa Timur' });
    expect(o?.customerNotes).toBeNull();
    expect(o?.totalIdr).toBe(100_000);
    const files = await ctx.db.select().from(modelFiles).where(eq(modelFiles.ownerId, c.id));
    expect(files.every((f) => f.expiresAt !== null)).toBe(true);
    expect(d.onFilesMarked).toHaveBeenCalledOnce();
    const audit = await ctx.db.select().from(auditLogs).where(eq(auditLogs.action, 'account.deleted'));
    expect(JSON.stringify(audit.map((a) => a.payloadJson))).not.toContain(c.email);

    // The link works once.
    await expect(confirmAccountDeletion(ctx.db, token, deps())).rejects.toMatchObject({
      code: 'invalid_token',
    });
  });

  it('rejects an expired link and one whose owner opened a new order meanwhile', async () => {
    const c = await customer();
    const mailer = new RecordingMailer();
    await requestAccountDeletion(ctx.db, c.id, deps(mailer, new Date(Date.now() - 2 * 3600 * 1000)));
    const old =
      new URL(mailer.sent.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? '').searchParams.get('token') ?? '';
    const expired = deps();
    await expect(confirmAccountDeletion(ctx.db, old, expired)).rejects.toMatchObject({
      code: 'expired_token',
    });

    await requestAccountDeletion(ctx.db, c.id, deps(mailer));
    const fresh =
      new URL(mailer.sent.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? '').searchParams.get('token') ?? '';
    await ctx.db.update(orders).set({ status: 'queued' }).where(eq(orders.id, c.orderId));
    const blocked = deps();
    await expect(confirmAccountDeletion(ctx.db, fresh, blocked)).rejects.toBeInstanceOf(AccountDataError);
    expect(expired.revokeSessions).not.toHaveBeenCalled();
    expect(blocked.revokeSessions).not.toHaveBeenCalled();
    const [u] = await ctx.db.select().from(user).where(eq(user.id, c.id));
    expect(u?.anonymizedAt).toBeNull();
  });
});

// @vitest-environment node
import {
  assessments,
  auditLogs,
  cartItems,
  carts,
  materials,
  modelFiles,
  orderItems,
  printers,
  qualityPresets,
  shopSettings,
  user,
} from '@taktils/db';
import { dockerAvailable, startMigratedDb } from '@taktils/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCartSnapshot } from '../cart.ts';
import { getDuitkuRuntime } from '../duitku.ts';
import { createCheckoutOrder } from '../orders.ts';
import {
  approveReview,
  extendReview,
  listExpiredReviews,
  listReviews,
  rejectReview,
  reviewModelFile,
} from './admin-reviews.ts';
import { adminFixtures, CUSTOMER, RecordingMailer, STAFF } from './test-fixtures.ts';

describe.skipIf(!dockerAvailable)('manual review (M9 Task 6)', () => {
  let ctx: Awaited<ReturnType<typeof startMigratedDb>>;
  let fx: Awaited<ReturnType<typeof adminFixtures>>;
  let seq = 0;

  beforeAll(async () => {
    ctx = await startMigratedDb();
    fx = await adminFixtures(ctx.db);
    await ctx.db
      .insert(user)
      .values({ id: 'rev-anon', name: 'Anon', email: 'x@anon.taktils.com', isAnonymous: true });
    await ctx.db
      .insert(shopSettings)
      .values({ id: 1, softLaunch: false })
      .onConflictDoUpdate({ target: shopSettings.id, set: { softLaunch: false } });
  }, 180_000);

  afterAll(async () => ctx?.stop());

  /** An upload that failed the automatic checks, sitting in `owner`'s cart (2 units). */
  async function reviewInCart(owner = CUSTOMER, inCart = true) {
    seq += 1;
    const [printer] = await ctx.db.select().from(printers).limit(1);
    const [pla] = await ctx.db.select().from(materials).where(eq(materials.code, 'PLA'));
    const [standar] = await ctx.db.select().from(qualityPresets).where(eq(qualityPresets.code, 'standar'));
    if (!printer || !pla || !standar) throw new Error('seed incomplete');
    const [model] = await ctx.db
      .insert(modelFiles)
      .values({
        ownerId: owner,
        originalFilename: `besar-${seq}.stl`,
        sha256: String(seq).padStart(64, 'b'),
        format: 'stl',
        sizeBytes: 5000,
        storageKey: `uploads/review-${seq}.stl`,
        dimXMm: 300,
        dimYMm: 120,
        dimZMm: 80,
        sourceType: 'UPLOAD',
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    if (!model) throw new Error('model');
    const [assessment] = await ctx.db
      .insert(assessments)
      .values({
        modelFileId: model.id,
        printerId: printer.id,
        nozzleDiameterMm: 0.4,
        materialCode: 'PLA',
        status: 'MANUAL_REVIEW',
        checksJson: {
          checks: [
            { code: 'fits_printer', status: 'MANUAL_REVIEW', message: 'Tidak muat di P1S', details: {} },
            { code: 'valid_file', status: 'PASS', message: 'OK', details: {} },
          ],
          parts: [],
        },
      })
      .returning();
    if (!assessment) throw new Error('assessment');
    if (inCart) {
      await ctx.db.insert(carts).values({ userId: owner }).onConflictDoNothing({ target: carts.userId });
      const [cart] = await ctx.db.select().from(carts).where(eq(carts.userId, owner));
      if (!cart) throw new Error('cart');
      await ctx.db.insert(cartItems).values({
        cartId: cart.id,
        itemType: 'UPLOAD_PRINT',
        modelFileId: model.id,
        assessmentId: assessment.id,
        filamentId: fx.hijauId,
        presetId: standar.id,
        quantity: 2,
        // The cart's own quote window is irrelevant for review items.
        quoteExpiresAt: new Date(Date.now() - 1000),
      });
    }
    return { model, assessment };
  }

  const deps = (mailer: RecordingMailer | null = null, now = new Date()) => ({
    mailer,
    appUrl: 'http://localhost:3000',
    now,
  });

  const cartItemFor = async (owner: string, assessmentId: string) => {
    const snap = await getCartSnapshot(ctx.db, owner);
    const [row] = await ctx.db.select().from(cartItems).where(eq(cartItems.assessmentId, assessmentId));
    return { snap, item: snap.items.find((i) => i.id === row?.id) };
  };

  it('lists only undecided reviews a customer asked for, with the failed checks', async () => {
    const { assessment } = await reviewInCart();
    const { assessment: notInCart } = await reviewInCart(CUSTOMER, false);
    const { pending } = await listReviews(ctx.db);
    const entry = pending.find((r) => r.assessmentId === assessment.id);
    expect(entry).toMatchObject({
      fileName: expect.stringMatching(/^besar-/),
      materialCode: 'PLA',
      dimsMm: [300, 120, 80],
      requests: 1,
      customer: { name: 'Pelanggan Admin', email: 'cust-admin@example.test' },
    });
    expect(entry?.issues).toEqual([
      { code: 'fits_printer', status: 'MANUAL_REVIEW', message: 'Tidak muat di P1S' },
    ]);
    expect(pending.some((r) => r.assessmentId === notInCart.id)).toBe(false);
  });

  it('holds the cart item until review, without the stale cart quote window', async () => {
    const { assessment } = await reviewInCart();
    const { snap, item } = await cartItemFor(CUSTOMER, assessment.id);
    expect(item).toMatchObject({ needsReview: true, quoteExpired: false, rejected: false });
    expect(snap.checkoutBlockedReasons).toContain('needs_review');
  });

  it('approves with an override price and estimate, emails the customer and unblocks checkout', async () => {
    const mailer = new RecordingMailer();
    const { assessment } = await reviewInCart();
    await expect(
      approveReview(
        ctx.db,
        STAFF,
        assessment.id,
        { unitPriceIdr: 0, weightG: 80, timeSeconds: 14_400 },
        deps(),
      ),
    ).rejects.toMatchObject({ code: 'price_invalid' });
    await expect(
      approveReview(
        ctx.db,
        STAFF,
        assessment.id,
        { unitPriceIdr: 85_000, weightG: 0, timeSeconds: 14_400 },
        deps(),
      ),
    ).rejects.toMatchObject({ code: 'estimate_invalid' });

    // Real clock: getCartSnapshot below judges quoteExpired against the current time.
    const now = new Date();
    await approveReview(
      ctx.db,
      STAFF,
      assessment.id,
      { unitPriceIdr: 85_000, weightG: 80, timeSeconds: 14_400, notes: 'Potong jadi 2 bagian' },
      deps(mailer, now),
    );
    const [row] = await ctx.db.select().from(assessments).where(eq(assessments.id, assessment.id));
    expect(row).toMatchObject({
      status: 'MANUAL_REVIEW',
      overridePriceIdr: 85_000,
      overrideWeightG: 80,
      overrideTimeSeconds: 14_400,
      reviewedBy: STAFF,
      reviewNotes: 'Potong jadi 2 bagian',
    });
    // quoteValidityDays from the seeded pricing config (7)
    expect(row?.overrideExpiresAt?.getTime()).toBe(now.getTime() + 7 * 86_400_000);
    expect(mailer.sent.at(-1)?.to).toBe('cust-admin@example.test');
    expect(mailer.sent.at(-1)?.text).toContain('85.000');

    const { item } = await cartItemFor(CUSTOMER, assessment.id);
    expect(item).toMatchObject({
      needsReview: false,
      quoteExpired: false,
      priceOverridden: true,
      unitPriceIdr: 85_000,
      linePriceIdr: 170_000,
      weightG: 80,
      printTimeSeconds: 14_400,
    });
    const audits = await ctx.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, assessment.id), eq(auditLogs.action, 'review.approve')));
    expect(audits).toHaveLength(1);
    expect((await listReviews(ctx.db)).pending.some((r) => r.assessmentId === assessment.id)).toBe(false);
  });

  it('expires an approved price after the quote window', async () => {
    const { assessment } = await reviewInCart();
    await approveReview(
      ctx.db,
      STAFF,
      assessment.id,
      { unitPriceIdr: 50_000, weightG: 40, timeSeconds: 3600 },
      deps(null, new Date(Date.now() - 8 * 86_400_000)),
    );
    const { snap, item } = await cartItemFor(CUSTOMER, assessment.id);
    expect(item).toMatchObject({ quoteExpired: true, priceOverridden: true });
    expect(snap.checkoutBlockedReasons).toContain('quote_expired');
  });

  it('lists expired approvals still in a cart and extends them', async () => {
    const mailer = new RecordingMailer();
    const approveAt = new Date('2026-11-01T00:00:00Z');
    const now = new Date('2026-12-01T03:00:00Z');
    const { assessment: expired } = await reviewInCart();
    const { assessment: fresh } = await reviewInCart();
    const { assessment: gone } = await reviewInCart(CUSTOMER, false);
    const input = { unitPriceIdr: 60_000, weightG: 50, timeSeconds: 7200 };
    await approveReview(ctx.db, STAFF, expired.id, input, deps(null, approveAt));
    await approveReview(ctx.db, STAFF, fresh.id, input, deps(null, new Date(now.getTime() - 1000)));
    await approveReview(ctx.db, STAFF, gone.id, input, deps(null, approveAt));

    const list = await listExpiredReviews(ctx.db, now);
    expect(list.some((r) => r.assessmentId === expired.id)).toBe(true);
    expect(list.some((r) => r.assessmentId === fresh.id)).toBe(false);
    expect(list.some((r) => r.assessmentId === gone.id)).toBe(false);
    expect(list.find((r) => r.assessmentId === expired.id)).toMatchObject({
      fileName: expect.stringMatching(/^besar-/),
      overrideExpiresAt: new Date('2026-11-08T00:00:00Z'),
    });

    await expect(extendReview(ctx.db, STAFF, fresh.id, deps(mailer, now))).rejects.toMatchObject({
      code: 'not_expired',
      status: 409,
    });
    const { expiresAt } = await extendReview(ctx.db, STAFF, expired.id, deps(mailer, now));
    expect(expiresAt.toISOString()).toBe('2026-12-08T03:00:00.000Z');
    const [row] = await ctx.db.select().from(assessments).where(eq(assessments.id, expired.id));
    expect(row?.overrideExpiresAt?.toISOString()).toBe('2026-12-08T03:00:00.000Z');
    expect(mailer.sent.at(-1)?.to).toBe('cust-admin@example.test');
    const audits = await ctx.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, expired.id), eq(auditLogs.action, 'review.extend')));
    expect(audits).toHaveLength(1);
    expect((await listExpiredReviews(ctx.db, now)).some((r) => r.assessmentId === expired.id)).toBe(false);
    // Never approved: nothing to extend.
    const { assessment: undecided } = await reviewInCart();
    await expect(extendReview(ctx.db, STAFF, undecided.id, deps(mailer, now))).rejects.toMatchObject({
      code: 'not_expired',
    });
  });

  it('rejects with a reason the customer sees in the cart and by email; anonymous carts get no email', async () => {
    const mailer = new RecordingMailer();
    const { assessment } = await reviewInCart();
    await expect(
      rejectReview(ctx.db, STAFF, assessment.id, { reason: ' ' }, deps(mailer)),
    ).rejects.toMatchObject({
      code: 'reason_required',
    });
    await rejectReview(ctx.db, STAFF, assessment.id, { reason: 'Model senjata' }, deps(mailer));
    const { snap, item } = await cartItemFor(CUSTOMER, assessment.id);
    expect(item).toMatchObject({ rejected: true, rejectionReason: 'Model senjata', needsReview: false });
    expect(snap.checkoutBlockedReasons).toContain('rejected');
    expect(mailer.sent.at(-1)?.text).toContain('Model senjata');
    await expect(
      approveReview(
        ctx.db,
        STAFF,
        assessment.id,
        { unitPriceIdr: 1000, weightG: 1, timeSeconds: 60 },
        deps(),
      ),
    ).rejects.toMatchObject({ code: 'already_rejected' });

    const anon = new RecordingMailer();
    const { assessment: anonReview } = await reviewInCart('rev-anon');
    await rejectReview(ctx.db, STAFF, anonReview.id, { reason: 'Tidak bisa dicetak' }, deps(anon));
    expect(anon.sent).toHaveLength(0);
  });

  it('locks the override price at checkout and flags the order line as overridden', async () => {
    const buyer = 'rev-buyer';
    await ctx.db
      .insert(user)
      .values({ id: buyer, name: 'Pembeli Review', email: 'rev-buyer@example.test', emailVerified: true });
    const { assessment } = await reviewInCart(buyer);
    await approveReview(
      ctx.db,
      STAFF,
      assessment.id,
      { unitPriceIdr: 85_000, weightG: 80, timeSeconds: 14_400 },
      deps(),
    );
    const order = await createCheckoutOrder(
      ctx.db,
      { id: buyer, email: 'rev-buyer@example.test', name: 'Pembeli Review', emailVerified: true },
      {
        address: {
          label: 'Rumah',
          recipientName: 'Pembeli Review',
          phone: '081234567890',
          street: 'Jl. Merdeka 10',
          destinationId: '10110',
          provinceName: 'DKI Jakarta',
          cityName: 'Jakarta Pusat',
          districtName: 'Gambir',
          isDefault: true,
        },
        saveAddress: false,
        serviceCode: 'EZ',
        paymentMethod: 'SP',
        locale: 'id',
      },
      { duitku: getDuitkuRuntime({ NODE_ENV: 'test' }), mailer: null },
    );
    if (!order) throw new Error('order missing');
    const [line] = await ctx.db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    expect(line).toMatchObject({
      isPriceOverridden: true,
      lockedUnitPriceIdr: 85_000,
      lockedLineTotalIdr: 170_000,
      estimatedWeightG: 160,
      estimatedTimeSeconds: 28_800,
      sliceResultId: null,
    });
  });

  it('resolves the original model for download, never for unknown reviews', async () => {
    const { assessment, model } = await reviewInCart();
    expect(await reviewModelFile(ctx.db, assessment.id)).toEqual({
      key: model.storageKey,
      filename: model.originalFilename,
    });
    expect(await reviewModelFile(ctx.db, '00000000-0000-7000-8000-000000000000')).toBeNull();
  });
});

import { quoteExpiresAt } from '@taktils/core';
import { assessments, cartItems, carts, type Database, modelFiles, user } from '@taktils/db';
import { type Mailer, type OrderEmailLocale, reviewApprovedEmail, reviewRejectedEmail } from '@taktils/mail';
import { and, desc, eq, isNotNull, isNull, lte, min, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getPathname } from '@/i18n/navigation.ts';
import { latestPricingConfig } from '../price.ts';
import { audit } from './audit.ts';

export class ReviewError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 422) {
    super(code);
    this.name = 'ReviewError';
    this.code = code;
    this.status = status;
  }
}

export type ReviewDeps = { mailer: Mailer | null; appUrl: string; locale?: OrderEmailLocale; now?: Date };

const issueSchema = z.object({ code: z.string(), status: z.string(), message: z.string() });
const checksSchema = z.object({ checks: z.array(issueSchema).catch([]) }).catch({ checks: [] });

/** Only what went wrong; passed checks are noise for the reviewer. */
const issuesOf = (checksJson: unknown) =>
  checksSchema
    .parse(checksJson)
    .checks.filter((c) => c.status !== 'PASS')
    .map(({ code, status, message }) => ({ code, status, message }));

const dims = (x: number | null, y: number | null, z: number | null): [number, number, number] | null =>
  x !== null && y !== null && z !== null ? [x, y, z] : null;

/** Review rows (file, customer, cart demand) for the assessments matching `where`. */
async function reviewRows(db: Database, where: SQL | undefined) {
  const requested = db
    .select({
      assessmentId: cartItems.assessmentId,
      requests: sql<number>`count(*)::int`.as('requests'),
      firstAt: min(cartItems.createdAt).as('first_at'),
      quantity: sql<number>`max(${cartItems.quantity})::int`.as('quantity'),
      userId: sql<string | null>`min(${carts.userId})`.as('user_id'),
    })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .where(isNotNull(cartItems.assessmentId))
    .groupBy(cartItems.assessmentId)
    .as('requested');

  const rows = await db
    .select({
      assessment: assessments,
      file: {
        name: modelFiles.originalFilename,
        format: modelFiles.format,
        sizeBytes: modelFiles.sizeBytes,
        x: modelFiles.dimXMm,
        y: modelFiles.dimYMm,
        z: modelFiles.dimZMm,
        volumeCm3: modelFiles.volumeCm3,
        deletedAt: modelFiles.deletedAt,
      },
      requests: requested.requests,
      firstAt: requested.firstAt,
      quantity: requested.quantity,
      customerName: user.name,
      customerEmail: user.email,
      customerAnonymous: user.isAnonymous,
    })
    .from(assessments)
    .innerJoin(modelFiles, eq(modelFiles.id, assessments.modelFileId))
    .innerJoin(requested, eq(requested.assessmentId, assessments.id))
    .leftJoin(user, eq(user.id, requested.userId))
    .where(where)
    .orderBy(requested.firstAt);

  return rows.map((r) => ({
    assessmentId: r.assessment.id,
    fileName: r.file.name,
    format: r.file.format,
    sizeBytes: r.file.sizeBytes,
    fileAvailable: r.file.deletedAt === null,
    dimsMm: dims(r.file.x, r.file.y, r.file.z),
    volumeCm3: r.file.volumeCm3,
    materialCode: r.assessment.materialCode,
    nozzleMm: r.assessment.nozzleDiameterMm,
    scaleFactor: r.assessment.scaleFactor,
    issues: issuesOf(r.assessment.checksJson),
    requests: r.requests,
    quantity: r.quantity,
    requestedAt: r.firstAt,
    customer:
      r.customerName && r.customerEmail && !r.customerAnonymous
        ? { name: r.customerName, email: r.customerEmail }
        : null,
    // The previous decision of a review sent back by the customer (null for a first request).
    suggestedUnitPriceIdr: r.assessment.overridePriceIdr,
    suggestedWeightG: r.assessment.overrideWeightG,
    suggestedTimeSeconds: r.assessment.overrideTimeSeconds,
    overrideExpiresAt: r.assessment.overrideExpiresAt,
  }));
}

/**
 * Manual reviews (PRD §5, §9): undecided MANUAL_REVIEW assessments a customer put in a cart, oldest
 * request first, plus the latest decisions for reference.
 */
export async function listReviews(db: Database) {
  const pending = await reviewRows(
    db,
    and(eq(assessments.status, 'MANUAL_REVIEW'), isNull(assessments.reviewedAt)),
  );

  const recent = await db
    .select({
      assessmentId: assessments.id,
      status: assessments.status,
      fileName: modelFiles.originalFilename,
      materialCode: assessments.materialCode,
      overridePriceIdr: assessments.overridePriceIdr,
      rejectionReason: assessments.rejectionReason,
      reviewedAt: assessments.reviewedAt,
      reviewerName: user.name,
    })
    .from(assessments)
    .innerJoin(modelFiles, eq(modelFiles.id, assessments.modelFileId))
    .leftJoin(user, eq(user.id, assessments.reviewedBy))
    .where(isNotNull(assessments.reviewedAt))
    .orderBy(desc(assessments.reviewedAt))
    .limit(20);

  return {
    pending: pending.map(({ overrideExpiresAt: _expires, ...review }) => review),
    recent,
  };
}

export type ReviewList = Awaited<ReturnType<typeof listReviews>>;

/**
 * Approved reviews whose price ran out while a customer still holds them in a cart, oldest
 * expiry first. Staff can extend them or leave them for the customer to re-request.
 */
export async function listExpiredReviews(db: Database, now = new Date()) {
  const rows = await reviewRows(
    db,
    and(
      eq(assessments.status, 'MANUAL_REVIEW'),
      isNotNull(assessments.reviewedAt),
      isNotNull(assessments.overridePriceIdr),
      lte(assessments.overrideExpiresAt, now),
    ),
  );
  return rows.sort((x, y) => (x.overrideExpiresAt?.getTime() ?? 0) - (y.overrideExpiresAt?.getTime() ?? 0));
}

export type ExpiredReviewList = Awaited<ReturnType<typeof listExpiredReviews>>;

/** The customer's original upload, for opening in Bambu Studio before deciding. */
export async function reviewModelFile(db: Database, assessmentId: string) {
  const [row] = await db
    .select({
      key: modelFiles.storageKey,
      filename: modelFiles.originalFilename,
      deletedAt: modelFiles.deletedAt,
    })
    .from(assessments)
    .innerJoin(modelFiles, eq(modelFiles.id, assessments.modelFileId))
    .where(eq(assessments.id, assessmentId))
    .limit(1);
  if (!row || row.deletedAt) return null;
  return { key: row.key, filename: row.filename };
}

async function lockAssessment(tx: Parameters<Parameters<Database['transaction']>[0]>[0], id: string) {
  const [row] = await tx
    .select({ status: assessments.status, modelFileId: assessments.modelFileId })
    .from(assessments)
    .where(eq(assessments.id, id))
    .for('update');
  if (!row) throw new ReviewError('not_found', 404);
  if (row.status === 'REJECT') throw new ReviewError('already_rejected', 409);
  if (row.status !== 'MANUAL_REVIEW') throw new ReviewError('not_reviewable', 409);
  return row;
}

/** Signed-in customers whose cart holds this review; anonymous visitors only see it in the cart. */
async function recipients(db: Database, assessmentId: string) {
  const rows = await db
    .selectDistinct({ name: user.name, email: user.email })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .innerJoin(user, eq(user.id, carts.userId))
    .where(
      and(eq(cartItems.assessmentId, assessmentId), eq(user.isAnonymous, false), isNull(user.anonymizedAt)),
    );
  return rows;
}

async function fileNameOf(db: Database, assessmentId: string) {
  const [row] = await db
    .select({ name: modelFiles.originalFilename })
    .from(assessments)
    .innerJoin(modelFiles, eq(modelFiles.id, assessments.modelFileId))
    .where(eq(assessments.id, assessmentId));
  return row?.name ?? 'model';
}

async function notify(
  db: Database,
  deps: ReviewDeps,
  assessmentId: string,
  build: (r: { name: string; email: string }, fileName: string) => Parameters<Mailer['send']>[0],
) {
  if (!deps.mailer) return;
  const [people, fileName] = await Promise.all([recipients(db, assessmentId), fileNameOf(db, assessmentId)]);
  for (const person of people) {
    try {
      await deps.mailer.send(build(person, fileName));
    } catch (err) {
      console.warn('[reviews] email failed:', err instanceof Error ? err.message : err);
    }
  }
}

const localized = (deps: ReviewDeps, href: '/keranjang' | '/unggah') =>
  `${deps.appUrl}${getPathname({ locale: deps.locale === 'en' ? 'en' : 'id', href })}`;

export const approveSchema = z.object({
  /** Price for one unit; the cart multiplies by quantity. */
  unitPriceIdr: z.number(),
  /** Reviewer's estimate for one unit (M9-Q4). */
  weightG: z.number(),
  timeSeconds: z.number(),
  notes: z.string().trim().max(1000).optional(),
});

export async function approveReview(
  db: Database,
  actorId: string,
  assessmentId: string,
  input: z.input<typeof approveSchema>,
  deps: ReviewDeps,
) {
  const data = approveSchema.parse(input);
  if (!Number.isInteger(data.unitPriceIdr) || data.unitPriceIdr < 1 || data.unitPriceIdr > 100_000_000) {
    throw new ReviewError('price_invalid');
  }
  if (
    !(data.weightG > 0 && data.weightG <= 10_000) ||
    !(data.timeSeconds > 0 && data.timeSeconds <= 14 * 86_400)
  ) {
    throw new ReviewError('estimate_invalid');
  }
  const now = deps.now ?? new Date();
  const config = await latestPricingConfig(db);
  const expiresAt = quoteExpiresAt(now, config.quoteValidityDays);

  await db.transaction(async (tx) => {
    await lockAssessment(tx, assessmentId);
    await tx
      .update(assessments)
      .set({
        overridePriceIdr: data.unitPriceIdr,
        overrideWeightG: data.weightG,
        overrideTimeSeconds: Math.round(data.timeSeconds),
        overrideExpiresAt: expiresAt,
        reviewedBy: actorId,
        reviewedAt: now,
        reviewNotes: data.notes || null,
        rejectionReason: null,
      })
      .where(eq(assessments.id, assessmentId));
    await audit(tx, {
      actorId,
      action: 'review.approve',
      entityType: 'assessment',
      entityId: assessmentId,
      payload: { unitPriceIdr: data.unitPriceIdr, weightG: data.weightG, timeSeconds: data.timeSeconds },
    });
  });

  await notify(db, deps, assessmentId, (person, fileName) =>
    reviewApprovedEmail({
      to: person.email,
      locale: deps.locale ?? 'id',
      customerName: person.name,
      fileName,
      unitPriceIdr: data.unitPriceIdr,
      expiresAt,
      cartUrl: localized(deps, '/keranjang'),
    }),
  );
  return { expiresAt };
}

/** Gives an expired approved price a fresh validity window without changing the price. */
export async function extendReview(
  db: Database,
  actorId: string,
  assessmentId: string,
  deps: ReviewDeps,
): Promise<{ expiresAt: Date }> {
  const now = deps.now ?? new Date();
  const config = await latestPricingConfig(db);
  const expiresAt = quoteExpiresAt(now, config.quoteValidityDays);

  const unitPriceIdr = await db.transaction(async (tx) => {
    await lockAssessment(tx, assessmentId);
    const [row] = await tx
      .select({
        reviewedAt: assessments.reviewedAt,
        price: assessments.overridePriceIdr,
        expires: assessments.overrideExpiresAt,
      })
      .from(assessments)
      .where(eq(assessments.id, assessmentId));
    if (
      !row ||
      row.reviewedAt === null ||
      row.price === null ||
      row.expires === null ||
      row.expires.getTime() > now.getTime()
    ) {
      throw new ReviewError('not_expired', 409);
    }
    await tx
      .update(assessments)
      .set({ overrideExpiresAt: expiresAt })
      .where(eq(assessments.id, assessmentId));
    await audit(tx, {
      actorId,
      action: 'review.extend',
      entityType: 'assessment',
      entityId: assessmentId,
      payload: { expiresAt: expiresAt.toISOString() },
    });
    return row.price;
  });

  await notify(db, deps, assessmentId, (person, fileName) =>
    reviewApprovedEmail({
      to: person.email,
      locale: deps.locale ?? 'id',
      customerName: person.name,
      fileName,
      unitPriceIdr,
      expiresAt,
      cartUrl: localized(deps, '/keranjang'),
    }),
  );
  return { expiresAt };
}

export const rejectSchema = z.object({ reason: z.string().max(500) });

export async function rejectReview(
  db: Database,
  actorId: string,
  assessmentId: string,
  input: z.input<typeof rejectSchema>,
  deps: ReviewDeps,
) {
  const reason = rejectSchema.parse(input).reason.trim();
  if (reason === '') throw new ReviewError('reason_required');
  const now = deps.now ?? new Date();
  await db.transaction(async (tx) => {
    await lockAssessment(tx, assessmentId);
    await tx
      .update(assessments)
      .set({
        status: 'REJECT',
        rejectionReason: reason,
        overridePriceIdr: null,
        overrideExpiresAt: null,
        reviewedBy: actorId,
        reviewedAt: now,
      })
      .where(eq(assessments.id, assessmentId));
    await audit(tx, {
      actorId,
      action: 'review.reject',
      entityType: 'assessment',
      entityId: assessmentId,
      payload: { reason },
    });
  });

  await notify(db, deps, assessmentId, (person, fileName) =>
    reviewRejectedEmail({
      to: person.email,
      locale: deps.locale ?? 'id',
      customerName: person.name,
      fileName,
      reason,
      uploadUrl: localized(deps, '/unggah'),
    }),
  );
}

/** Undecided reviews a customer is waiting on, for the /admin overview. */
export async function pendingReviewCount(db: Database): Promise<number> {
  const rows = await db
    .selectDistinct({ id: assessments.id })
    .from(assessments)
    .innerJoin(cartItems, eq(cartItems.assessmentId, assessments.id))
    .where(and(eq(assessments.status, 'MANUAL_REVIEW'), isNull(assessments.reviewedAt)));
  return rows.length;
}

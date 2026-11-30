import { createHash, randomBytes } from 'node:crypto';
import {
  account,
  accountDeletionRequests,
  addresses,
  cartItems,
  carts,
  type Database,
  modelFiles,
  orders,
  session,
  user,
} from '@plastix/db';
import { accountDeletionEmail, type Mailer, type OrderEmailLocale } from '@plastix/mail';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getPathname } from '@/i18n/navigation.ts';
import { audit } from './admin/audit.ts';

export class AccountDataError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 409) {
    super(code);
    this.name = 'AccountDataError';
    this.code = code;
    this.status = status;
  }
}

export type AccountDataDeps = {
  mailer: Mailer | null;
  appUrl: string;
  locale?: OrderEmailLocale;
  now?: Date;
  /** Starts the worker's retention run now instead of waiting for 03:00 (best effort). */
  onFilesMarked?: () => Promise<void>;
  /** Signs the user out everywhere through Better Auth (database and Valkey session cache). */
  revokeSessions?: (userId: string) => Promise<void>;
};

/** From checkout until delivery an order still needs the customer's files and address. */
const OPEN_STATUSES = ['awaiting_payment', 'paid', 'queued', 'printing', 'qc', 'packed', 'shipped'] as const;
const TOKEN_TTL_MINUTES = 60;

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Shown on /akun so the buttons explain themselves before anyone presses them. */
export async function hasOpenOrders(db: Database | Tx, userId: string): Promise<boolean> {
  const [open] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.userId, userId), inArray(orders.status, [...OPEN_STATUSES])))
    .limit(1);
  return Boolean(open);
}

async function assertNoOpenOrders(db: Database | Tx, userId: string) {
  if (await hasOpenOrders(db, userId)) throw new AccountDataError('active_orders');
}

/**
 * Puts every model file of the customer under the worker's retention (`expires_at = now`), which
 * deletes the bytes and any content shared with no one else. Cart lines go at once.
 */
async function markFiles(tx: Tx, userId: string, now: Date): Promise<number> {
  const files = await tx
    .update(modelFiles)
    .set({ expiresAt: now })
    .where(
      and(eq(modelFiles.ownerId, userId), eq(modelFiles.sourceType, 'UPLOAD'), isNull(modelFiles.deletedAt)),
    )
    .returning({ id: modelFiles.id });
  if (files.length > 0) {
    await tx.delete(cartItems).where(
      inArray(
        cartItems.modelFileId,
        files.map((f) => f.id),
      ),
    );
  }
  return files.length;
}

async function kickRetention(deps: AccountDataDeps) {
  try {
    await deps.onFilesMarked?.();
  } catch (err) {
    // The nightly run picks the files up anyway.
    console.warn('[account-data] retention trigger failed:', err instanceof Error ? err.message : err);
  }
}

/** "Hapus semua file model saya" (PRD §8): blocked while an order still needs them. */
export async function deleteMyFiles(db: Database, userId: string, deps: AccountDataDeps) {
  const now = deps.now ?? new Date();
  const files = await db.transaction(async (tx) => {
    await assertNoOpenOrders(tx, userId);
    const n = await markFiles(tx, userId, now);
    await audit(tx, {
      actorId: userId,
      action: 'account.files_deleted',
      entityType: 'user',
      entityId: userId,
      payload: { files: n },
    });
    return n;
  });
  if (files > 0) await kickRetention(deps);
  return { files };
}

/** Step 1 of deleting the account: a one-time link by email; nothing changes until it is used. */
export async function requestAccountDeletion(db: Database, userId: string, deps: AccountDataDeps) {
  const now = deps.now ?? new Date();
  await assertNoOpenOrders(db, userId);
  const [person] = await db
    .select({
      name: user.name,
      email: user.email,
      isAnonymous: user.isAnonymous,
      anonymizedAt: user.anonymizedAt,
    })
    .from(user)
    .where(eq(user.id, userId));
  if (!person || person.isAnonymous || person.anonymizedAt) throw new AccountDataError('not_found', 404);

  const token = randomBytes(32).toString('base64url');
  await db.transaction(async (tx) => {
    await tx.delete(accountDeletionRequests).where(eq(accountDeletionRequests.userId, userId));
    await tx.insert(accountDeletionRequests).values({
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + TOKEN_TTL_MINUTES * 60_000),
    });
  });

  const path = getPathname({ locale: deps.locale === 'en' ? 'en' : 'id', href: '/hapus-akun' });
  if (deps.mailer) {
    await deps.mailer.send(
      accountDeletionEmail({
        to: person.email,
        locale: deps.locale ?? 'id',
        customerName: person.name,
        confirmUrl: `${deps.appUrl}${path}?token=${token}`,
        expiresMinutes: TOKEN_TTL_MINUTES,
      }),
    );
  }
}

/** Keeps only what an order needs as a financial record; the street, phone and name go (M9-Q5). */
function prunedAddress(snapshot: unknown): Record<string, string> {
  const s = (snapshot ?? {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const key of ['cityName', 'provinceName'] as const) {
    if (typeof s[key] === 'string') out[key] = s[key];
  }
  return out;
}

/**
 * Step 2: anonymises the user in one transaction. The row stays because paid orders reference it
 * (`orders.user_id` is restrict); name, email, sign-in, sessions, addresses and cart go, order
 * addresses shrink to city and province, and every model file goes to retention.
 */
export async function confirmAccountDeletion(db: Database, token: string, deps: AccountDataDeps) {
  const now = deps.now ?? new Date();
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new AccountDataError('invalid_token', 400);

  // Validate before revoking, so an invalid link never signs anyone out.
  const [pending] = await db
    .select()
    .from(accountDeletionRequests)
    .where(eq(accountDeletionRequests.tokenHash, hashToken(token)));
  if (!pending || pending.usedAt) throw new AccountDataError('invalid_token', 400);
  if (pending.expiresAt.getTime() <= now.getTime()) throw new AccountDataError('expired_token', 410);
  await assertNoOpenOrders(db, pending.userId);
  // Sessions also live in Valkey (secondary storage) with the old email in them: deleting the
  // `session` rows alone leaves the browser signed in. Better Auth reads the session list from
  // the database to revoke them, so this runs before the transaction removes those rows.
  await deps.revokeSessions?.(pending.userId);

  const userId = await db.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.tokenHash, hashToken(token)))
      .for('update');
    if (!request || request.usedAt) throw new AccountDataError('invalid_token', 400);
    if (request.expiresAt.getTime() <= now.getTime()) throw new AccountDataError('expired_token', 410);
    await assertNoOpenOrders(tx, request.userId);

    const id = request.userId;
    await tx
      .update(accountDeletionRequests)
      .set({ usedAt: now })
      .where(eq(accountDeletionRequests.id, request.id));
    await tx
      .update(user)
      .set({
        name: 'Pelanggan terhapus',
        email: `deleted+${id}@invalid.taktils.com`,
        emailVerified: false,
        image: null,
        phone: null,
        banned: true,
        banReason: 'account_deleted',
        anonymizedAt: now,
      })
      .where(eq(user.id, id));
    await tx.delete(session).where(eq(session.userId, id));
    await tx.delete(account).where(eq(account.userId, id));
    await tx.delete(addresses).where(eq(addresses.userId, id));
    await tx.delete(carts).where(eq(carts.userId, id));

    const userOrders = await tx
      .select({ id: orders.id, snapshot: orders.shippingAddressSnapshotJson })
      .from(orders)
      .where(eq(orders.userId, id));
    for (const o of userOrders) {
      await tx
        .update(orders)
        .set({ shippingAddressSnapshotJson: prunedAddress(o.snapshot), customerNotes: null })
        .where(eq(orders.id, o.id));
    }
    const files = await markFiles(tx, id, now);
    // No email, name or address here: the audit trail must not undo the deletion.
    await audit(tx, {
      actorId: null,
      action: 'account.deleted',
      entityType: 'user',
      entityId: id,
      payload: { orders: userOrders.length, files },
    });
    return id;
  });
  await kickRetention(deps);
  return { userId };
}

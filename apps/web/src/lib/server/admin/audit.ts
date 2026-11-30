import { auditLogs, type Database } from '@taktils/db';

/** A database or an open transaction: audit rows are written inside the change they describe. */
export type DbOrTx = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

export type AuditEntry = {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  payload?: Record<string, unknown>;
};

/** Every admin change leaves a row (PRD §12 AuditLog). Never put customer PII in the payload. */
export async function audit(db: DbOrTx, entry: AuditEntry): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    payloadJson: entry.payload ?? {},
  });
}

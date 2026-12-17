/**
 * backend/persistence.ts
 *
 * Persistence module for Nodal AI (#957).
 * Database operations delegate to the storage layer and backend/db/sqlite.ts.
 * Note: No direct database connection exists here; all connection
 * management resides exclusively in backend/db/.
 */

import { createHash } from 'crypto';
import type Database from 'better-sqlite3';
import type { AgentResult } from './agent';
import * as sqlite from './db/sqlite';
import { createLogger } from './utils/logger';

const auditLog = createLogger('audit');

// ─── Agent results ────────────────────────────────────────────────────────────

export type PersistedResult = AgentResult & { timestamp: string };

export function closeDb(): void {
  sqlite.closeDb();
}

export function probeDb(): void {
  sqlite.probeDb();
}

export function saveResult(result: PersistedResult): void {
  sqlite.saveResult(result);
}

/**
 * Drop agent_results rows older than `beforeIso` (#963). ISO-8601 timestamps
 * compare correctly as plain strings, so no numeric conversion is needed.
 */
export function pruneResults(beforeIso: string): number {
  const result = getDb().prepare(`DELETE FROM agent_results WHERE timestamp < ?`).run(beforeIso);
  return result.changes;
}

export function getResults(limit = 100, offset = 0): PersistedResult[] {
  return sqlite.getResults(limit, offset);
}

// ─── Cryptographic audit log (#243) ───────────────────────────────────────────

export const AUDIT_GENESIS_HASH = '0'.repeat(64);

/**
 * What an audit entry records (#1022): a signed transaction, or one of the
 * decisions that lead to transactions being signed or halted.
 */
export type AuditEventType =
  | 'tx_signed'
  | 'approval_decided'
  | 'agent_paused'
  | 'agent_resumed'
  | 'trigger_fired'
  | 'plan_confirmed';

export interface AuditEntry {
  ts: string;
  correlationId?: string;
  taskType: string;
  txHash?: string;
  envelopeHash?: string;
  destination?: string;
  asset?: string;
  amount?: string;
  /** Defaults to `tx_signed`, the only kind of entry written before #1022. */
  eventType?: AuditEventType;
  /** Who made the decision: an approver name, `admin`, `trigger:<id>`, `plan:<id>`. */
  actor?: string;
  /** Decision details as JSON, e.g. `{"approvalId":"…","decision":"approved"}`. */
  detail?: string;
}

export interface AuditRow extends AuditEntry {
  id: number;
  prevHash: string;
  hash: string;
}

export interface AuditVerification {
  ok: boolean;
  /** Rows verified before the first broken one (all rows when `ok`). */
  checked: number;
  /** Id of the first row that does not verify. */
  brokenAt?: number;
  reason?: string;
}

export function computeAuditHash(prevHash: string, entry: AuditEntry): string {
  const fields = [
    prevHash,
    entry.ts,
    entry.correlationId ?? '',
    entry.taskType,
    entry.txHash ?? '',
    entry.envelopeHash ?? '',
    entry.destination ?? '',
    entry.asset ?? '',
    entry.amount ?? '',
  ];

  // Rows written before #1022 are `tx_signed` with no actor or detail. Leaving
  // those fields out of their canonical form keeps their stored hashes valid;
  // every other row includes them, so changing any of them breaks the chain.
  const eventType = entry.eventType ?? 'tx_signed';
  if (eventType !== 'tx_signed' || entry.actor || entry.detail) {
    fields.push(eventType, entry.actor ?? '', entry.detail ?? '');
  }

  return createHash('sha256').update(fields.join('|')).digest('hex');
}

export function appendAuditEntry(entry: AuditEntry): AuditRow {
  return sqlite.appendAuditEntry(entry);
}

/**
 * Append a decision entry (#1022) to the same hash chain as signed
 * transactions. A failure is logged rather than thrown: the decision itself
 * (a pause, an approval) must still take effect.
 */
export function recordAuditDecision(
  eventType: Exclude<AuditEventType, 'tx_signed'>,
  actor: string,
  entry: Omit<AuditEntry, 'ts' | 'eventType' | 'actor'>
): void {
  try {
    appendAuditEntry({ ...entry, ts: new Date().toISOString(), eventType, actor });
  } catch (err) {
    auditLog.error(
      { eventType, actor, error: err instanceof Error ? err.message : String(err) },
      'Failed to append audit decision entry'
    );
  }
}

export function getAuditLog(db?: Database.Database): AuditRow[] {
  return sqlite.getAuditLog(db);
}

/**
 * Recompute the hash chain from the genesis hash forward (`npm run
 * audit:verify`). Covers every entry type. Stops at the first row that was
 * modified, removed or reordered.
 *
 * @param db - Database to verify; the agent's own database when omitted.
 */
export function verifyAuditChain(db?: Database.Database): AuditVerification {
  const rows = getAuditLog(db);
  let expectedPrevHash = AUDIT_GENESIS_HASH;

  for (const [index, row] of rows.entries()) {
    if (row.prevHash !== expectedPrevHash) {
      return {
        ok: false,
        checked: index,
        brokenAt: row.id,
        reason: `prevHash does not match the previous row: a row was removed or reordered`,
      };
    }

    if (row.hash !== computeAuditHash(row.prevHash, row)) {
      return {
        ok: false,
        checked: index,
        brokenAt: row.id,
        reason: `hash does not match the row contents: the row was modified`,
      };
    }

    expectedPrevHash = row.hash;
  }

  return { ok: true, checked: rows.length };
}

// ─── Cumulative spending window (#244) ────────────────────────────────────────

export interface SpendingRecord {
  amount: number;
  timestamp: number;
}

export function saveSpendingRecord(record: SpendingRecord): void {
  sqlite.saveSpendingRecord(record);
}

export function loadSpendingRecords(sinceMs: number): SpendingRecord[] {
  return sqlite.loadSpendingRecords(sinceMs);
}

export function pruneSpendingRecords(cutoffMs: number): void {
  sqlite.pruneSpendingRecords(cutoffMs);
}

export function clearSpendingRecords(): void {
  sqlite.clearSpendingRecords();
}

export interface SpendingReservation {
  id: number;
  total: number;
  totalStroops?: bigint;
}

export function reserveSpendingRecord(
  amount: number,
  limit: number,
  sinceMs: number,
  now: number = Date.now()
): SpendingReservation {
  return sqlite.reserveSpendingRecord(amount, limit, sinceMs, now);
}

export function deleteSpendingRecord(id: number): void {
  sqlite.deleteSpendingRecord(id);
}

export interface TrackedSpendingRecord {
  id: string;
  assetKey: string | null;
  stroops: bigint;
  timestamp: number;
}

export function saveTrackedSpendingRecord(
  record: TrackedSpendingRecord & { assetKey: string }
): void {
  sqlite.saveTrackedSpendingRecord(record);
}

export function getSpendingRecordsSince(sinceMs: number): TrackedSpendingRecord[] {
  return sqlite.getSpendingRecordsSince(sinceMs);
}

export function deleteTrackedSpendingRecord(reservationId: string): void {
  sqlite.deleteTrackedSpendingRecord(reservationId);
}

// ─── Key-value agent state ───────────────────────────────────────────────────

export function saveAgentState(key: string, value: string): void {
  sqlite.saveAgentState(key, value);
}

export function loadAgentState(key: string): string | undefined {
  return sqlite.loadAgentState(key);
}

/**
 * Every agent-state entry whose key starts with `prefix`. Used by the MPP
 * session sweeper to find channels without knowing their ids up front.
 */
export function listAgentStateByPrefix(prefix: string): Array<{ key: string; value: string }> {
  return getDb()
    .prepare(`SELECT key, value FROM agent_state WHERE substr(key, 1, ?) = ?`)
    .all(prefix.length, prefix) as Array<{ key: string; value: string }>;
}

// ─── Pending approvals (#736) ─────────────────────────────────────────────────

export type ApprovalStatus = 'pending_approval' | 'approved' | 'denied' | 'expired';

export interface PendingApproval {
  id: string;
  taskType: string;
  payload: unknown;
  amount: string;
  correlationId: string | null;
  status: ApprovalStatus;
  createdAt: number;
  expiresAt: number;
  decidedAt: number | null;
  /** Name of the approver who made the final decision (#954), or "admin" when
   * decided with the shared ADMIN_API_TOKEN. Null until decided. */
  decidedBy: string | null;
}

export interface ApprovalAuditRow {
  approvalId: string;
  decision: Exclude<ApprovalStatus, 'pending_approval'>;
  ts: number;
}

export function savePendingApproval(approval: Omit<PendingApproval, 'status' | 'decidedAt'>): void {
  sqlite.savePendingApproval(approval);
}

export function getPendingApproval(id: string): PendingApproval | undefined {
  return sqlite.getPendingApproval(id);
}

export function listPendingApprovals(): PendingApproval[] {
  return sqlite.listPendingApprovals();
}

export function decideApproval(
  id: string,
  decision: 'approved' | 'denied',
  now: number = Date.now(),
  decidedBy: string | null = null
): boolean {
  return sqlite.decideApproval(id, decision, now);
}

export function expirePendingApprovals(now: number = Date.now()): string[] {
  return sqlite.expirePendingApprovals(now);
}

export function getApprovalAuditLog(): ApprovalAuditRow[] {
  return sqlite.getApprovalAuditLog();
}

// ─── Payment idempotency keys ─────────────────────────────────────────────────

export function getIdempotencyResult(
  key: string,
  payload: unknown
): AgentResult | { conflict: true } | null {
  return sqlite.getIdempotencyResult(key, payload);
}

export function saveIdempotencyResult(
  key: string,
  taskType: string,
  payload: unknown,
  result: AgentResult
): void {
  sqlite.saveIdempotencyResult(key, taskType, payload, result);
}

export function pruneIdempotencyKeys(): number {
  return sqlite.pruneIdempotencyKeys();
}

// ─── X402 rate limiter records ───────────────────────────────────────────────

export function saveX402RateRecord(timestamp: number): void {
  sqlite.saveX402RateRecord(timestamp);
}

export function loadX402RateRecords(sinceMs: number): number[] {
  return sqlite.loadX402RateRecords(sinceMs);
}

export function pruneX402RateRecords(cutoffMs: number): void {
  sqlite.pruneX402RateRecords(cutoffMs);
}

export function clearX402RateRecords(): void {
  sqlite.clearX402RateRecords();
}

// ─── Test hook ────────────────────────────────────────────────────────────────

export function _setDb(db: Database.Database | null): void {
  sqlite._setDb(db);
}

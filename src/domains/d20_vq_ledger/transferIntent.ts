export type TransferKind = 'transfer' | 'tip';

export interface TransferIntent {
  id: string;
  actor: string;
  recipient: string;
  username: string;
  amount: number;
  type: TransferKind;
  note: string;
}

export interface TransferReceipt {
  id: string;
  recipient_id: string;
  amount: number;
  type: TransferKind;
  description: string;
  created_at: string;
}

export type TransferOutcome =
  | { success: true; receipt: TransferReceipt }
  | { success: false; error: string; definitive: boolean };

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const keyFor = (actor: string) => 'vq.confirmed-transfer.v1:' + actor;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function validTransferAmount(amount: number): boolean {
  return Number.isFinite(amount) && amount > 0 && amount <= Number.MAX_SAFE_INTEGER / 10000 &&
    Math.abs(amount * 10000 - Math.round(amount * 10000)) < 0.000001;
}

export function readTransferIntent(store: Store, actor: string): TransferIntent | null {
  const raw = store.getItem(keyFor(actor));
  if (raw === null) return null;
  const i = JSON.parse(raw) as TransferIntent;
  if (!i || i.actor !== actor || !uuid.test(i.id) || !uuid.test(i.recipient) ||
      typeof i.username !== 'string' || !validTransferAmount(i.amount) ||
      !['tip', 'transfer'].includes(i.type) || typeof i.note !== 'string' || i.note.length > 200) {
    // Never replace unknown persisted commands with new payment identifiers.
    throw new Error('Your saved transfer cannot be safely restored. Check your transaction history.');
  }
  return i;
}

export function persistTransferIntent(store: Store, intent: TransferIntent): TransferIntent {
  const existing = readTransferIntent(store, intent.actor);
  if (existing) return existing;
  store.setItem(keyFor(intent.actor), JSON.stringify(intent));
  const saved = readTransferIntent(store, intent.actor);
  if (!saved || saved.id !== intent.id) throw new Error('Could not safely save the transfer.');
  return saved;
}

export function acknowledgeTransferIntent(store: Store, intent: TransferIntent): void {
  if (readTransferIntent(store, intent.actor)?.id === intent.id) store.removeItem(keyFor(intent.actor));
}

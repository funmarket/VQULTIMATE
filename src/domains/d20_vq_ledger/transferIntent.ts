export type TransferKind = 'transfer' | 'tip';

export interface TransferIntent {
  id: string;
  actor: string;
  recipientProfileId: string;
  recipientRef: string;
  username: string;
  amount: number;
  type: TransferKind;
  note: string;
}

export interface TransferReceipt {
  id: string;
  recipient_ref: string;
  amount: number;
  type: TransferKind;
  description: string;
  created_at: string;
}

export type TransferOutcome =
  | { success: true; receipt: TransferReceipt }
  | { success: false; error: string; definitive: boolean; retired?: boolean };

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const prefixFor = (actor: string) => 'vq.confirmed-transfer.v2:' + actor + ':';
const keyFor = (actor: string, id: string) => prefixFor(actor) + id;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const opaque = /^[0-9a-f]{64}$/i;

export function validTransferAmount(amount: number): boolean {
  return Number.isFinite(amount) && amount > 0 && amount <= Number.MAX_SAFE_INTEGER / 10000 &&
    Math.abs(amount * 10000 - Math.round(amount * 10000)) < 0.000001;
}

export function readExactTransferIntent(store: Store, actor: string, id: string): TransferIntent | null {
  const raw = store.getItem(keyFor(actor, id));
  if (raw === null) return null;
  const i = JSON.parse(raw) as TransferIntent;
  if (!i || i.actor !== actor || i.id !== id || !uuid.test(i.id) || !opaque.test(i.recipientRef) ||
      typeof i.recipientProfileId !== 'string' || !i.recipientProfileId ||
      typeof i.username !== 'string' || !validTransferAmount(i.amount) ||
      !['tip', 'transfer'].includes(i.type) || typeof i.note !== 'string' || Array.from(i.note).length > 200) {
    throw new Error('Your saved transfer cannot be safely restored. Check your transaction history.');
  }
  return i;
}

export function readTransferIntent(store: Store, actor: string): TransferIntent | null {
  const prefix = prefixFor(actor);
  // Each separately confirmed intent owns its own atomic storage item. Two tabs
  // cannot overwrite another command, even if both observe an empty queue.
  const ids: string[] = [];
  for (let n = 0; n < store.length; n++) {
    const key = store.key(n);
    if (key?.startsWith(prefix)) ids.push(key.slice(prefix.length));
  }
  for (const id of ids.sort()) {
    const intent = readExactTransferIntent(store, actor, id);
    if (intent) return intent;
  }
  return null;
}

export function persistTransferIntent(store: Store, intent: TransferIntent): TransferIntent {
  const exact = readExactTransferIntent(store, intent.actor, intent.id);
  if (exact) return exact;
  const pending = readTransferIntent(store, intent.actor);
  if (pending) return pending;
  store.setItem(keyFor(intent.actor, intent.id), JSON.stringify(intent));
  const saved = readExactTransferIntent(store, intent.actor, intent.id);
  if (!saved) throw new Error('Could not safely save the transfer.');
  return saved;
}

export function acknowledgeTransferIntent(store: Store, intent: TransferIntent): void {
  if (readExactTransferIntent(store, intent.actor, intent.id)) store.removeItem(keyFor(intent.actor, intent.id));
}

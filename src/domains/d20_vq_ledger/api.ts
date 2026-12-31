import { supabase } from '@/lib/supabase';
import { VqAccount, VQTransaction } from './types';
import { toAuthId } from '../d01_auth';
import type { TransferIntent, TransferOutcome, TransferReceipt } from './transferIntent';

export interface VQTransactionHistory {
  transactions: VQTransaction[];
  error: string | null;
}

// null means "could not load": never show an invented balance.
export async function fetchVqAccount(userId: string): Promise<VqAccount | null> {
  try {
    const authUuid = await resolveAuthUuid(userId);
    if (!authUuid) return null;
    const { data, error } = await supabase
      .from('vq_accounts')
      .select('*')
      .eq('user_id', authUuid)
      .maybeSingle();
    return error ? null : (data as VqAccount | null);
  } catch {
    return null;
  }
}

export async function fetchUserTransactions(userId: string): Promise<VQTransactionHistory> {
  try {
    const authUuid = await resolveAuthUuid(userId);
    if (!authUuid) {
      return { transactions: [], error: 'Sign in again to load your transactions.' };
    }

    const { data, error } = await supabase
      .from('vq_transactions')
      .select('*')
      .or(`from_user_id.eq.${authUuid},to_user_id.eq.${authUuid}`)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return { transactions: [], error: 'Could not load your transactions.' };
    }

    return { transactions: (data || []).map(row => ({ ...row, incoming: row.to_user_id === authUuid })) as VQTransaction[], error: null };
  } catch {
    return { transactions: [], error: 'Could not load your transactions.' };
  }
}

// A balance or history is only ever readable for the signed-in account.
export async function resolveAuthUuid(identifier: string): Promise<string | null> {
  return resolveTransferActor(identifier);
}

export async function lookupUserByHandle(handle: string): Promise<{ id: string; username: string } | null> {
  const clean = handle.replace(/^@/, '').trim().toLowerCase();
  if (!/^[a-z0-9_.-]+$/.test(clean)) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, handle')
    .or(`handle.ilike.${clean},id.eq.${clean},id.eq.usr_${clean}`)
    .limit(10);
  // "_" is a wildcard in ilike, so keep only the exact name.
  const match = data?.find(row => [String(row.handle).toLowerCase(), row.id, row.id.replace(/^usr_/, '')].includes(clean));
  if (error || !match) return null;
  return { id: String(match.id), username: String(match.handle || clean) };
}

// Capture the authenticated actor, including supported legacy profile links.
export async function resolveTransferActor(profileId: string): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || await toAuthId(profileId) !== data.user.id) return null;
  const { data: session } = await supabase.auth.getSession();
  return session.session?.user.id === data.user.id ? data.user.id : null;
}

export async function resolveTransferRecipient(actor: string, profileId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('rpc_vq_recipient', {
    p_actor: actor, p_profile_id: profileId
  });
  if (error) throw new Error(error.message);
  return typeof data === 'string' ? data : null;
}

export async function executeVqTransfer(intent: TransferIntent): Promise<TransferOutcome> {
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || auth.user?.id !== intent.actor) {
      return { success: false, definitive: false, error: 'Account changed. Reopen the transfer with the original account.' };
    }
    const { data, error } = await supabase.rpc('rpc_send_vq_intent', {
      p_actor: intent.actor,
      p_profile_id: intent.recipientProfileId,
      p_recipient_ref: intent.recipientRef,
      p_amount: intent.amount,
      p_type: intent.type,
      p_note: intent.note,
      p_key: intent.id
    });
    if (!error && data?.success) {
      const receipt = data.receipt as TransferReceipt | undefined;
      if (receipt?.id && receipt.recipient_ref === intent.recipientRef && Number(receipt.amount) === intent.amount &&
          receipt.type === intent.type && receipt.description === intent.note) {
        return { success: true, receipt };
      }
    }
    if (!error && data?.success === false && ['insufficient_balance', 'invalid_transfer', 'blocked', 'adult', 'suspended'].includes(data.code)) {
      return { success: false, definitive: true, error: data.error || 'Transfer refused.' };
    }
    if (!error && data?.success === false && data.code === 'retired_intent') {
      return { success: false, definitive: true, retired: true, error: data.error };
    }
    // A transport error, conflicting key or malformed reply is not evidence that no debit occurred.
    return { success: false, definitive: false,
      error: data?.code === 'intent_conflict' ? 'Transfer details conflict with an existing receipt. Check your transaction history.' :
        'Transfer not confirmed. Retry the same saved transfer to retrieve its result.' };
  } catch {
    return { success: false, definitive: false, error: 'Connection lost. Retry the same saved transfer to retrieve its result.' };
  }
}

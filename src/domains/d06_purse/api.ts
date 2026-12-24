import { supabase } from '@/lib/supabase';
import { VqAccount, VQTransaction, TransactionType } from './types';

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
      return { transactions: [], error: null };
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
export async function resolveAuthUuid(_identifier: string): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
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

export async function executeVqTransfer(params: {
  toUserId: string;
  amount: number;
  type: TransactionType;
  description?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('rpc_send_vq', {
      p_recipient: params.toUserId,
      p_amount: params.amount,
      p_type: params.type,
      p_note: params.description || 'Transfer between explorers',
      p_key: crypto.randomUUID()
    });

    if (error || !data?.success) {
      return { success: false, error: error?.message || data?.error || 'Transfer failed.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Transfer execution failed.' };
  }
}

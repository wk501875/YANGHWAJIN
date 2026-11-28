import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** null until VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set; the app then runs on example data. */
export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;

export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    // Edge function errors carry our { status, result } JSON in the response body.
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.result ?? '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  return data as T;
}

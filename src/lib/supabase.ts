import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'folio-supabase-auth',
        storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      },
    })
  : null;

export const BOOKS_BUCKET = 'books';
export const BOOKS_TABLE = 'books';

/** Helper to format any Supabase / Storage / JS error cleanly for the UI */
export function formatErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const e = err as {
      message?: string;
      error_description?: string;
      details?: string;
      hint?: string;
      statusCode?: string | number;
      code?: string;
    };
    const parts: string[] = [];
    const main = e.message || e.error_description;
    if (main) parts.push(main);
    if (e.code) parts.push(`code: ${e.code}`);
    if (e.statusCode) parts.push(`status: ${e.statusCode}`);
    if (e.hint) parts.push(`hint: ${e.hint}`);
    if (parts.length > 0) return parts.join(' — ');
  }
  return fallback;
}

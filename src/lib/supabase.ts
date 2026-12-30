import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Language } from './i18n';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Null until the project is connected, see .env.example. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

export interface Member {
  id: string;
  household_id: string;
  user_id: string | null;
  email: string;
  display_name: string;
  language: Language;
}

export const MEMBER_FIELDS = 'id, household_id, user_id, email, display_name, language';

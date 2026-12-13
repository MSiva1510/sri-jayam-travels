import { isSupabaseConfigured } from '../lib/supabase.js'

export const DATABASE_PROVIDERS = {
  SUPABASE: 'supabase',
  LOCAL: 'localStorage',
}

export function getDatabaseProvider() {
  return isSupabaseConfigured() ? DATABASE_PROVIDERS.SUPABASE : DATABASE_PROVIDERS.LOCAL
}

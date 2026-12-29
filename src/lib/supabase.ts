import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://mhwogeifcvfjfhnrviue.supabase.co'
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_-HaBQTH8tKRYJ1PGfdZ0_Q_cCfzTNSr'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

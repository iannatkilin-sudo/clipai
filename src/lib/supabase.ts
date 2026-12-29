import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://mlivogwfqvlfqjfnrnba.supabase.co'
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1saXZvZ3dmcXZsZnFqZm5ybmJhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg1NDA2MzIsImV4cCI6MjExNDExNjYzMn0.mm1Ko2zrcEfZDVGq3ECsOql3wcnF0Z4OtsRTGciltNE'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

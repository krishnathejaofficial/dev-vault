import { createClient } from '@supabase/supabase-js'

// We are pasting the keys directly here to fix the connection error
const supabaseUrl = "https://cszocjtpjltfyjfgerpg.supabase.co"
const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNzem9janRwamx0ZnlqZmdlcnBnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0NzUzMTEsImV4cCI6MjA4MjA1MTMxMX0.5tkoMYu2261pVx6L6Rwd7U-WW802sSYb7TYm88bDOoA"

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
// The Edge Function itself: reads its settings and hands every request to core.mjs. See README.md before deploying.
import { service } from './core.mjs'

const get = (name: string) => Deno.env.get(name) ?? ''
const keys = JSON.parse(get('SUPABASE_PUBLISHABLE_KEYS') || '{}')

Deno.serve(service({
  url: get('SUPABASE_URL'),
  apikey: keys.default || get('SUPABASE_ANON_KEY'),
  google: get('MOSDIT_GOOGLE_KEY'),
  origins: get('MOSDIT_SITE_ORIGINS').split(',').map((x) => x.trim()).filter(Boolean),
}))

// The Edge Function itself: reads its settings and hands every request to core.mjs. See README.md before deploying.
import { service } from './core.mjs'

const get = (name: string) => Deno.env.get(name) ?? ''
const keys = JSON.parse(get('SUPABASE_PUBLISHABLE_KEYS') || '{}')

Deno.serve(service({
  url: get('SUPABASE_URL'),
  apikey: keys.default || get('SUPABASE_ANON_KEY'),
  // a new master key goes in a secret of its own: a saved secret is not shown again, so nobody has to type the old one
  master: [get('MOSDIT_VAULT_KEYS_NEW'), get('MOSDIT_VAULT_KEYS')].filter(Boolean).join(','),
  gate: get('MOSDIT_VAULT_GATE'),
  origins: get('MOSDIT_SITE_ORIGINS').split(',').map((x) => x.trim()).filter(Boolean),
}))

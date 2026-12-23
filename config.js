/* מוסדית settings. Fill in the two values from Supabase: Project Settings > API (or "Connect").
   The anon/publishable key is meant to be public: the database rules (RLS) are what protect the data.
   NEVER put the service_role / secret key here. */
/* If supabaseUrl changes, change it in the Content-Security-Policy line of index.html too (connect-src). */
window.MOSDIT_CONFIG = {
  supabaseUrl: "https://eqobahftwykbnggteyvx.supabase.co",
  supabaseAnonKey: "sb_publishable_NTPHQBqc2XZPB4VsGF3kew_zPPRz2P0",   // publishable key (safe to be public)
  captchaSiteKey: "0x4AAAAAAGxDpWO_DYCaE4or",     // Cloudflare Turnstile site key (Turnstile widget on the salulpost account)
  googleEnabled: true,         // set to true after Google sign-in is set up in Supabase
  allowSignupRequests: true     // true: people can ask to join and wait for your approval.
                                // false: no new accounts at all (you add users yourself in Supabase).
};

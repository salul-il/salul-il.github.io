#!/usr/bin/env bash
# Checks that the live site and its database answer, without signing in. Used by .github/workflows/monitor.yml.
# SITE=https://... checks another address. HEADERS=1 also requires the Cloudflare security headers.
set -uo pipefail
cd "$(dirname "$0")/.."
SITE="${SITE:-https://salul-il.github.io}"; SITE="${SITE%/}"
URL=$(sed -n 's/^ *supabaseUrl: *"\([^"]*\)".*/\1/p' config.js)
KEY=$(sed -n 's/^ *supabaseAnonKey: *"\([^"]*\)".*/\1/p' config.js)
bad=0
# four tries over about two minutes, so a short hiccup does not send an email
try(){ local name=$1 i; shift
  for i in 1 2 3 4; do if "$@"; then echo "OK   $name"; return 0; fi; [ "$i" = 4 ] || sleep "${WAIT:-$((i*20))}"; done
  echo "::error::FAILED: $name"; bad=1; }
has(){ curl -fsSL --max-time 20 "$1" | grep -F -- "$2" >/dev/null; }
# "ok", or a refusal by the database itself (42501) once keepalive is closed to visitors
database(){ curl -sS --max-time 20 -X POST "$URL/rest/v1/rpc/keepalive" -H "apikey: $KEY" -H 'Content-Type: application/json' -d '{}' | grep -E '^"ok"$|"42501"' >/dev/null; }
signin(){ curl -fsS --max-time 20 "$URL/auth/v1/health" -H "apikey: $KEY" >/dev/null; }
closed(){ local c; c=$(curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$URL/rest/v1/$1?select=*&limit=1" -H "apikey: $KEY"); [ "$c" != 200 ]; }
certificate(){ local h=${SITE#https://}; echo | openssl s_client -connect "$h:443" -servername "$h" 2>/dev/null | openssl x509 -noout -checkend 864000 >/dev/null; }
# a new account must confirm its email address (Supabase: Authentication > Sign In / Providers > Email)
confirm(){ curl -fsS --max-time 20 "$URL/auth/v1/settings" -H "apikey: $KEY" | grep -E '"mailer_autoconfirm": *false' >/dev/null; }
# a sign-in attempt without the bot check must be refused before the password is even looked at
captcha(){ curl -sS --max-time 20 -X POST "$URL/auth/v1/token?grant_type=password" -H "apikey: $KEY" -H 'Content-Type: application/json' \
  -d '{"email":"monitor@example.invalid","password":"not-a-real-password-1"}' | grep -i captcha >/dev/null; }
headers(){ local h; h=$(curl -fsSI --max-time 20 "$SITE/" | tr 'A-Z' 'a-z'); for x in strict-transport-security x-frame-options x-content-type-options 'content-security-policy:.*frame-ancestors'; do grep -q "^$x" <<<"$h" || return 1; done; }
# without 404.html Cloudflare answers any address with the home page, and a file that is missing goes unnoticed
missing(){ [ "$(curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$SITE/no-such-page")" = 404 ]; }
try "the home page opens" has "$SITE/" 'id="v-login"'
try "the code of the site opens" has "$SITE/assets/app.js" MosditApp
try "the privacy page opens" has "$SITE/privacy.html" 'מדיניות פרטיות'
try "the certificate is valid for 10 more days" certificate
try "the database answers" database
try "the sign-in service answers" signin
for t in items profiles activity_log; do try "visitors cannot read $t" closed "$t"; done
try "a new account must confirm its email" confirm
try "the bot check is enforced at sign-in" captcha
try "an address that does not exist is refused" missing
[ "${HEADERS:-}" = 1 ] && try "the security headers are present" headers
exit $bad

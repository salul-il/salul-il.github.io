/* The mail worker (Cloudflare Email Routing). For each message sent to inbox+code@...:
   checks who sent it, finds the dates with the same rules as the site (assets/mailparse.js), and passes the database
   only a title, the lines around the dates and a fingerprint. The message and its files are not stored anywhere.
   It holds one secret that opens one function (mail_receive in supabase/mail-in.sql), and no database key. */
import '../../assets/mailparse.js';

const MAX = 25 * 1024 * 1024, M = globalThis.MosditMail, SERVER = 'mx.cloudflare.net';
const NO = { unknown: 'No such address', closed: 'This address is not active', sender: 'The sender is not allowed or could not be verified', limit: 'Too many messages, try again tomorrow' };

export async function summary(u, now) {
  const top = M.split(M.latin(u)), m = M.parse(u, { names: true }), today = M.dayOf(now);
  const from = M.verified(top.h, SERVER), s = M.suggest(m, [], today);
  const mark = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m.id || m.from + '\n' + m.subject + '\n' + m.date + '\n' + m.text)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const out = { from, origin: m.origin, title: s.title, due: s.due || null, dates: s.dates.slice(0, 8), files: m.files.length, mark };
  if (from === 'forwarding-noreply@google.com') {
    const l = /https:\/\/(?:mail|mail-settings)\.google\.com\/[^\s<>"']{1,1400}/.exec(m.text);
    out.link = l ? l[0] : null;
  }
  return out;
}

export default {
  async email(message, env) {
    const code = /\+([0-9a-f]{20})@/i.exec(message.to);
    if (!code) return message.setReject(NO.unknown);
    if (message.rawSize > MAX) return message.setReject('Message too big');
    let msg;
    try { msg = await summary(new Uint8Array(await new Response(message.raw).arrayBuffer()), new Date()); }
    catch (e) { return message.setReject('The message could not be read'); }
    const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/mail_receive', {
      method: 'POST',
      headers: { apikey: env.SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.MAIL_SECRET, box_code: code[1].toLowerCase(), msg })
    });
    // An error here makes the sending server see a failure, instead of a message that disappears in silence.
    if (!r.ok) throw new Error('database answered ' + r.status);
    const answer = await r.json();
    if (NO[answer]) message.setReject(NO[answer]);
  }
};

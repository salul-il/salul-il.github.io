/* A local stand-in for Supabase, for the tests only: a make-believe sign-in in front of a local PostgreSQL that was built
   from the files in supabase/, so the site runs against the real tables, functions and access rules.
   It never contacts the real project. Tokens are not signed, and the authenticator code is always CODE. */
'use strict';
const crypto = require('crypto'), pg = require('pg');
const CODE = '123456', MAIL_CODE = '654321', PASSWORD = 'Test-only-12345';
pg.types.setTypeParser(1082, v => v);                     // date stays text, as Supabase returns it
pg.types.setTypeParser(20, v => Number(v));               // bigint is a number in Supabase's JSON

/* the site gets a time to the microsecond, as from Supabase. A Date of JavaScript would cut it, and a time that is sent back would not be found */
const EXACT = { getTypeParser: (id, f) => id === 1184 ? v => v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00') : pg.types.getTypeParser(id, f) };

const seconds = () => Math.floor(Date.now() / 1000);
const part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const name = s => {                                       // a column, or json->>key. Anything else is dropped
  const j = /^([a-z_]+)(->>?)([a-z_]+)$/.exec(s);
  return j ? `"${j[1]}"${j[2]}'${j[3]}'` : '"' + s.replace(/[^a-z0-9_]/g, '') + '"';
};
const column = s => name(s) + (s.includes('->') ? ` as "${s.split(/->>?/)[1].replace(/[^a-z0-9_]/g, '')}"` : '');   // the answer has the name of the key, as from Supabase
const problem = (status, code, msg) => [status, { code: status, error_code: code, msg }];

const ROWS = 1000; // Supabase returns at most this many rows for one request, whatever the site asks for

async function start() {
  const host = process.env.PGHOST || 'localhost';
  if (!/^(localhost|127\.0\.0\.1|\/.*)$/.test(host)) throw new Error('Local databases only');
  const connect = async types => {
    const c = new pg.Client({ types, host, port: +process.env.PGPORT || 5432, user: process.env.PGUSER || 'postgres', database: process.env.MOSDIT_DB || 'mosdit_test' });
    await c.connect(); return c;
  };
  const root = await connect(), site = await connect(EXACT);   // root sets up the example users. site has only the caller's rights
  /* what this test file says the database does not have yet: a function, or 'table.column'. Never rename or drop it in the
     database itself: other test files run at the same moment on the same database */
  const absent = new Set((process.env.ABSENT || '').split(',').filter(Boolean));   // ABSENT=save_once: a database that did not get this function yet
  if (!(await root.query("select to_regclass('public.save_keys') t")).rows[0].t) absent.add('save_once');   // a database that really did not: a test then cuts the save itself and not the question before it
  const users = new Map(), refresh = new Map(), started = new Map(), links = new Map();

  /* a user whose request to join was already handled. profile: values for public.profiles */
  async function addUser(profile = {}, meta = {}) {
    const id = crypto.randomUUID(), email = `test-${id}@test.invalid`;
    await root.query('insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at) values($1,$2,$3,now())', [id, email, meta]);
    const p = { status: 'approved', role: 'user', license_until: '2099-01-01', ...profile }, k = Object.keys(p);
    await root.query(`update public.profiles set ${k.map((x, i) => `${name(x)}=$${i + 2}`).join(',')} where id=$1`,
      [id, ...k.map(x => x === 'institutions' ? JSON.stringify(p[x]) : p[x])]);
    const u = { id, email, password: PASSWORD, factors: [] }; users.set(id, u); return u;
  }
  /* what the link in the confirmation mail does: the address is verified, and the browser returns to the site with a code.
     Only the browser that asked to join can exchange the code for a sign-in, as in Supabase (PKCE) */
  async function confirm(email) {
    const u = [...users.values()].find(x => x.email === email), code = crypto.randomUUID();
    await root.query('update auth.users set email_confirmed_at=now() where id=$1', [u.id]);
    u.unconfirmed = false; links.set(code, u); return '?code=' + code;
  }
  async function publicUser(u) {
    const r = await root.query('select raw_user_meta_data m from auth.users where id=$1', [u.id]);
    return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: r.rows[0].m, identities: [], created_at: new Date().toISOString(), factors: u.factors };
  }
  async function session(u, aal, sid = crypto.randomUUID()) {
    const now = seconds(), token = crypto.randomUUID();
    if (!started.has(sid)) started.set(sid, now);
    refresh.set(token, { u, aal, sid });
    await root.query(`insert into auth.sessions(id,user_id,aal,ip,user_agent) values($1,$2,$3,'203.0.113.7','Test browser')
      on conflict(id) do update set aal=excluded.aal`, [sid, u.id, aal]);
    await root.query('update auth.users set last_sign_in_at=now() where id=$1', [u.id]);
    const claims = { sub: u.id, aal, role: 'authenticated', session_id: sid, iat: now, exp: now + 3600, amr: [{ method: 'password', timestamp: started.get(sid) }] };
    return { access_token: [part({ alg: 'HS256', typ: 'JWT' }), part(claims), 'unsigned'].join('.'), token_type: 'bearer', expires_in: 3600,
      expires_at: now + 3600, refresh_token: token, user: await publicUser(u) };
  }

  /* one statement at a time, with the role and the token of the caller, as PostgREST does */
  let last = Promise.resolve();
  function asCaller(claims, text, values) {
    const run = async () => {
      await site.query('begin');
      try {
        await site.query("select set_config('request.jwt.claims',$1,true)", [claims ? JSON.stringify(claims) : '']);
        await site.query('set local role ' + (claims ? 'authenticated' : 'anon'));
        const r = await site.query(text, values); await site.query('commit'); return r;
      } catch (e) { await site.query('rollback'); throw e; }
    };
    const p = last.then(run); last = p.catch(() => {}); return p;
  }

  async function auth(action, method, q, body, claims) {
    if (action === 'token') {
      if (q.get('grant_type') === 'password') {
        if (!(body.gotrue_meta_security || {}).captcha_token) return problem(400, 'captcha_failed', 'captcha');
        const u = [...users.values()].find(x => x.email === body.email);
        if (!u || body.password !== (u.password || PASSWORD)) return problem(400, 'invalid_credentials', 'Invalid login credentials');
        return u.unconfirmed ? problem(400, 'email_not_confirmed', 'Email not confirmed') : [200, await session(u, 'aal1')];
      }
      if (q.get('grant_type') === 'pkce') {
        const u = links.get(body.auth_code), proof = crypto.createHash('sha256').update(body.code_verifier || '').digest('base64url');
        if (!u || proof !== u.challenge) return problem(400, 'bad_code_verifier', 'code challenge does not match');
        links.delete(body.auth_code); return [200, await session(u, 'aal1')];
      }
      const s = refresh.get(body.refresh_token);
      return s && (await root.query('select 1 from auth.sessions where id=$1', [s.sid])).rowCount ? [200, await session(s.u, s.aal, s.sid)] : problem(400, 'refresh_token_not_found', 'refresh token');
    }
    if (action === 'otp') return [200, {}];
    if (action === 'verify') {
      const u = [...users.values()].find(x => x.email === body.email);
      return u && body.token === MAIL_CODE ? [200, await session(u, 'aal1')] : problem(403, 'otp_expired', 'Token has expired or is invalid');
    }
    if (action === 'signup') {                            // the answer has no session: the address is not verified yet
      if (!(body.gotrue_meta_security || {}).captcha_token) return problem(400, 'captcha_failed', 'captcha');
      const u = { id: crypto.randomUUID(), email: body.email.toLowerCase(), factors: [], password: body.password, challenge: body.code_challenge, unconfirmed: true };
      if ([...users.values()].some(x => x.email === u.email)) return problem(422, 'user_already_exists', 'User already registered');
      await root.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)', [u.id, u.email, body.data || {}]);
      users.set(u.id, u); return [200, await publicUser(u)];
    }
    const u = claims && users.get(claims.sub); if (!u) return problem(401, 'no_authorization', 'not signed in');
    if (action === 'user') {
      if (method === 'PUT' && body.data) await root.query('update auth.users set raw_user_meta_data=raw_user_meta_data||$2 where id=$1', [u.id, body.data]);
      if (method === 'PUT' && body.password) { u.password = body.password; u.sentCurrent = body.current_password; }
      return [200, await publicUser(u)];
    }
    if (action === 'logout') {
      const scope = q.get('scope') || 'global';
      await root.query(`delete from auth.sessions where user_id=$1 and ($2='global' or (id=$3) = ($2='local'))`, [u.id, scope, claims.session_id]);
      return [204, null];
    }
    const gone = method === 'DELETE' && /^factors\/([^/]+)$/.exec(action);
    if (gone) {                                             // as Supabase: only a session that passed the second step
      if (claims.aal !== 'aal2') return problem(422, 'insufficient_aal', 'AAL2 session is required to unenroll a verified factor');
      u.factors = u.factors.filter(x => x.id !== gone[1]); await root.query('delete from auth.mfa_factors where id=$1', [gone[1]]);
      return [200, { id: gone[1] }];
    }
    if (action === 'factors') {
      const f = { id: crypto.randomUUID(), friendly_name: body.friendly_name, factor_type: 'totp', status: 'unverified', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      u.factors.push(f);
      return [200, { id: f.id, type: 'totp', friendly_name: f.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>', secret: 'EXAMPLE', uri: 'otpauth://example' } }];
    }
    const m = /^factors\/([^/]+)\/(challenge|verify)$/.exec(action), f = m && u.factors.find(x => x.id === m[1]);
    if (f && m[2] === 'challenge') return [200, { id: 'challenge', type: 'totp', expires_at: seconds() + 300 }];
    if (f) {
      if (body.code !== (f.code || CODE)) return problem(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      f.status = 'verified';
      await root.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified') on conflict(id) do nothing", [f.id, u.id]);
      return [200, await session(u, 'aal2', claims.session_id)];
    }
    return problem(404, 'not_found', action);
  }

  /* the rows that were asked for, in SQL. from: how many values come before these */
  function conditions(q, from) {
    const where = [], values = [], put = v => { values.push(v); return '$' + (from + values.length); };
    for (const [k, v] of q) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
      const x = /^(eq|lt|gt|is|in|like|not\.like)\.(.*)$/.exec(v);
      if (!x || x[1] === 'is' && x[2] !== 'null') return { bad: [400, { message: 'filter not supported by the stand-in: ' + k + '=' + v }] };
      if (x[1] === 'is') where.push(name(k) + ' is null');
      else if (x[1] === 'in') where.push(name(k) + '=any(' + put(x[2].slice(1, -1).split(',')) + ')');
      else where.push(name(k) + { eq: '=', lt: '<', gt: '>', like: ' like ', 'not.like': ' not like ' }[x[1]] + put(x[2]));
    }
    return { values, sql: where.length ? ' where ' + where.join(' and ') : '' };
  }
  const sorted = q => q.get('order') ? ' order by ' + q.get('order').split(',').map(x => name(x.split('.')[0]) + (/desc/.test(x) ? ' desc' : '')).join(',') : '';

  async function rest(path, method, q, body, claims) {
    const rpc = /^rpc\/(\w+)$/.exec(path), json = v => v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
    if (rpc) {
      const k = Object.keys(body || {});
      const f = (await root.query("select proretset, proargnames, proargtypes::regtype[]::text[] types from pg_proc where proname=$1 and pronamespace='public'::regnamespace", [rpc[1]])).rows[0];
      if (!f || absent.has(rpc[1])) return [404, { code: 'PGRST202', message: 'Could not find the function' }];
      const isJson = x => /^json/.test(f.types[(f.proargnames || []).indexOf(x)] || '');
      const w = conditions(q, k.length); if (w.bad) return w.bad;   // a function that returns rows takes the same choice of rows and columns as a table
      const r = await asCaller(claims, `select ${f.proretset && q.get('select') ? q.get('select').split(',').map(column).join(',') : '*'} from public.${name(rpc[1])}(${k.map((x, i) => name(x) + '=>$' + (i + 1)).join(',')})${w.sql}${sorted(q)}`, [...k.map(x => isJson(x) && body[x] !== null ? JSON.stringify(body[x]) : body[x]), ...w.values]);
      if (f.proretset) { const at = +q.get('offset') || 0; return [200, r.rows.slice(at, at + Math.min(+q.get('limit') || ROWS, ROWS))]; }
      const v = r.rows[0] ? Object.values(r.rows[0])[0] : null; return v === '' || v === null ? [204, null] : [200, v];
    }
    const w = conditions(q, 0), page = ` limit ${Math.min(+q.get('limit') || ROWS, ROWS)} offset ${+q.get('offset') || 0}`;
    if (w.bad) return w.bad; const values = w.values;
    const asked = [...q.keys(), ...(q.get('select') || '').split(','), ...Object.keys(body || {})], none = asked.find(x => absent.has(path + '.' + x));
    if (none) return [400, method === 'GET' ? { code: '42703', message: `column ${path}.${none} does not exist` } : { code: 'PGRST204', message: `Could not find the '${none}' column` }];
    const table = 'public.' + name(path), filter = w.sql;
    if (method === 'GET') {
      return [200, (await asCaller(claims, `select ${q.get('select').split(',').map(column).join(',')} from ${table}${filter}${sorted(q)}${page}`, values)).rows];
    }
    if (method === 'PATCH') { const k = Object.keys(body); return [200, (await asCaller(claims, `update ${table} set ${k.map((x, i) => `${name(x)}=$${values.length + i + 1}`)}${filter} returning ${(q.get('select') || 'org_id').split(',').map(name)}`, [...values, ...k.map(x => json(body[x]))])).rows]; }
    if (method === 'DELETE') { const back = q.get('select'), r = await asCaller(claims, `delete from ${table}${filter}${back ? ' returning ' + back.split(',').map(name) : ''}`, values); return back ? [200, r.rows] : [204, null]; }
    if (method === 'POST') {
      const k = Object.keys(body), on = q.get('on_conflict');
      const back = q.get('select');
      const r = await asCaller(claims, `insert into ${table}(${k.map(name)}) values(${k.map((_, i) => '$' + (i + 1))})` +
        (on ? ` on conflict(${on.split(',').map(name)}) do update set ${k.map(x => `${name(x)}=excluded.${name(x)}`)}` : '') + (back ? ` returning ${back.split(',').map(name)}` : ''), k.map(x => json(body[x])));
      return [201, back ? r.rows : null];
    }
    return [405, { message: 'not supported by the stand-in: ' + method }];
  }

  async function answer(method, address, body, authorization) {
    const u = new URL(address), token = (authorization || '').replace(/^Bearer /, '');
    let claims = null; try { claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); } catch { /* the public key, not a token */ }
    if (u.pathname.startsWith('/auth/v1/')) return auth(u.pathname.slice(9), method, u.searchParams, body, claims);
    try { return await rest(u.pathname.replace('/rest/v1/', ''), method, u.searchParams, body, claims); } catch (e) {
      if (e.code === '42P01') return [404, { code: 'PGRST205', message: 'Could not find the table' }];
      return [e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }];
    }
  }
  return { root, absent, addUser, confirm, answer, stop: () => Promise.all([root.end(), site.end()]) };
}
module.exports = { start, CODE, MAIL_CODE, PASSWORD };

/* Two bodies on one database, and nobody of one reaches the other. Straight to the tables and the functions, around the screens.
   supabase/tests/access.sql says who may call what. Here the question is what comes back and what is left behind:
   every row of a body carries a mark, every answer and every error is searched for a mark of the other body, and after every call that
   was not refused the rows of the other body are compared with what they were. The tables and the functions are taken from the
   database itself, so a new one is tried without adding it here (a new argument needs a line in values(), and the test says so).
   Everything is invented, runs in one transaction, and is rolled back. */
'use strict';
const node = require('node:test'), { before, after } = node, assert = require('assert/strict'), pg = require('pg'), crypto = require('crypto');
/* no browser is opened here, so the checks of the other two browsers do not repeat these minutes */
const skip = (process.env.BROWSER || 'chromium') !== 'chromium' && 'the database only, once', test = (name, f) => node.test(name, { skip }, f);
const GATE = 'made up', NEVER = '42501';
const uuid = () => crypto.randomUUID();
const mark = tag => `CNRYz${tag}z`, MARK = /CNRYz([A-Za-z0-9]+)z/g;
/* letters of a mark are allowed inside a ciphertext, so the encrypted cards carry one too */
const cipher = tag => `v1.${'a'.repeat(16)}.${mark(tag).padEnd(40, 'a')}`, wrapped = tag => `k1.m1.${'a'.repeat(16)}.${mark(tag).padEnd(64, 'a')}`;
const FRESH = `k1.m1.${'a'.repeat(16)}.${'b'.repeat(64)}`, KEYMARK = 'a'.repeat(43);
const VAULT = ['payees', 'team', 'budgets', 'transfers', 'schedule', 'pupils', 'absences', 'forecasts', 'banks', 'fees'], REQ = ['expenses', 'upkeep'];
let c, MODS, U = {}, O = {}, ID = {};            // people, organizations, and the ids of the rows of each organization
const tagOf = new Map();                         // id -> the tag of what it belongs to

const q = async (s, v) => (await c.query(s, v)).rows;
/* who works where. two: signed in with the second step */
const PEOPLE = {
  owner:      { at: '',  role: 'manager', two: 1 },
  owner1:     { at: '',  role: 'manager' },
  finance:    { at: '',  role: 'staff', two: 1, perms: { expenses: 'write', payees: 'write', banks: 'read', budget: 'write' } },
  head:       { at: '1', role: 'manager', two: 1 },
  head2:      { at: '2', role: 'manager', two: 1 },
  secretary:  { at: '1', role: 'staff', two: 1, perms: { upkeep: 'write', expenses: 'write', pupils: 'write', docs: 'read' } },
  secretary1: { at: '1', role: 'staff', perms: { upkeep: 'write', expenses: 'write', pupils: 'write', docs: 'read' } },
  teacher:    { at: '1', role: 'staff', two: 1, perms: { myschedule: 'read' } },
  external:   { at: '1', role: 'external', two: 1, perms: { budget: 'read', expenses: 'read' } },
  ended:      { at: '1', role: 'staff', two: 1, until: -1, perms: { upkeep: 'write', expenses: 'write', pupils: 'write', budget: 'write' } },
  removed:    { at: '1', gone: 1, two: 1 },
};
const user = async (name, o = {}) => {
  const id = uuid(), tag = 'N' + (o.body || '') + (o.at || '') || 'N';
  await q("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)", [id, `${mark('U' + name)}@test.invalid`.toLowerCase(), { org_name: 'x' }]);
  if (o.two) await q("insert into auth.mfa_factors(user_id,status) values($1,'verified')", [id]);
  await q("update public.profiles set status=$2, role=$3, full_name=$4, phone='0500000000', license_until=$5, modules=$6, max_institutions=2, request_note=$7 where id=$1",
    [id, o.status || 'approved', o.sys || 'user', mark(tag === 'N' ? 'U' + name : tag), o.license || null, o.modules || [], mark('U' + name)]);
  U[name] = { name, id, aal: o.two ? 'aal2' : 'aal1', ...o }; tagOf.set(id, tag === 'N' ? 'U' + name : tag); return U[name];
};

/* every try: with the role and the token of the caller. Comes back with the error or the whole answer, and whether a row that belongs
   to the other side is not what it was. Always undone */
const SETUP = `
create schema sep;
create function sep.snap(pat text) returns text language plpgsql security definer as $$
declare t record; h text; out_ text := ''; begin
  for t in select n.nspname s, c.relname r from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public','auth','net') order by 1, 2 loop
    execute format('select coalesce(md5(string_agg(x, '''' order by x)), '''') from (select t::text x from %I.%I t) z where x ~* $1', t.s, t.r) into h using pat;
    out_ := out_ || t.s || '.' || t.r || '=' || h || ';';
  end loop; return out_; end $$;
create table sep.t as select c.oid o from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public','auth','net');
/* how many rows this transaction touched so far. Comparing all the rows is slow, and is done only when this moved */
create function sep.touched() returns numeric language sql as $$ select sum(pg_stat_get_xact_tuples_inserted(o) + pg_stat_get_xact_tuples_updated(o) + pg_stat_get_xact_tuples_deleted(o)) from sep.t $$;
create function sep.try(claims text, who text, stmt text, pat text, was text) returns jsonb language plpgsql as $$
declare r jsonb; n bigint; now_ text; w numeric; begin
  w := sep.touched();
  begin
    perform set_config('request.jwt.claims', claims, true); execute 'set local role ' || who;
    if stmt ~ '^select' then execute 'select coalesce(jsonb_agg(to_jsonb(z)), ''[]'') from (' || stmt || ') z' into r; n := jsonb_array_length(r);
    else execute stmt; get diagnostics n = row_count; end if;
    reset role;
    if pat <> '' and sep.touched() <> w then now_ := sep.snap(pat); end if;
    raise exception using errcode = 'ZZ999', message = jsonb_build_object('n', n, 'out', r, 'changed', case when now_ <> was then
       (select jsonb_agg(split_part(a, '=', 1)) from unnest(string_to_array(now_, ';')) with ordinality x(a, i) where a <> (string_to_array(was, ';'))[i]) end)::text;
  exception when sqlstate 'ZZ999' then return sqlerrm::jsonb;
    when others then return jsonb_build_object('code', sqlstate, 'error', sqlerrm); end;
end $$;`;
const claims = u => u.id ? JSON.stringify({ sub: u.id, aal: u.aal, role: 'authenticated', session_id: ID[u.name] && ID[u.name].session }) : '';
const attempt = async (u, stmt, pat = '', was = '') => (await q('select sep.try($1,$2,$3,$4,$5) r', [claims(u), u.id ? 'authenticated' : 'anon', stmt, pat, was]))[0].r;
const json = v => `'${JSON.stringify(v).replace(/'/g, "''")}'`;
const lit = v => v === null ? 'null' : Array.isArray(v) ? `array[${v.map(lit).join(',')}]` : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : `'${String(v).replace(/'/g, "''")}'`;

/* the marks and the ids that are in an answer. Ids that were in the question say nothing */
const found = (text, asked) => {
  const s = new Set([...text.matchAll(MARK)].map(m => m[1]).concat([...text.matchAll(/cnryz([a-z0-9]+)z/g)].map(m => 'mail:' + m[1])));
  for (const m of text.matchAll(/[0-9a-f]{8}-[0-9a-f-]{27}/g)) if (tagOf.has(m[0]) && !asked.includes(m[0])) s.add('id:' + tagOf.get(m[0]));
  return [...s];
};

async function world() {
  await q(SETUP); MODS = (await q('select public.org_known_modules() m'))[0].m;
  await q('delete from public.vault_config'); await q('insert into public.vault_config(enabled,gate) values(true,$1)', [crypto.createHash('sha256').update(GATE).digest('hex')]);
  await q("insert into public.vault_marks(kid,mark) values('m1',$1) on conflict do nothing", [KEYMARK]);
  for (const b of ['A', 'B']) {
    for (const x of ['', '1', '2']) {
      const t = b + x, id = O[t] = uuid(); tagOf.set(id, t);
      await q('insert into public.orgs(id,kind,parent,name,reg_no,code,modules,license_until,max_institutions,max_members) values($1,$2,$3,$4,$5,$6,$7,$8,5,60)',
        [id, x ? 'institution' : 'owner', x ? O[b] : null, mark(t), '', x ? String(b.charCodeAt(0) * 100 + +x) : '', MODS, x ? null : '2099-01-01']);
    }
    for (const [k, p] of Object.entries(PEOPLE)) {
      const u = await user(b + k, { ...p, body: b }); u.org = O[b + p.at];
      await q('insert into public.org_members(org_id,user_id,role,title,perms,valid_until) values($1,$2,$3,$4,$5,case when $6::int is not null then public.today_il()+$6 end)',
        [u.org, u.id, p.role || 'staff', mark('N' + b + p.at), p.perms || {}, p.until ?? null]);
      if (p.gone) await q('delete from public.org_members where user_id=$1', [u.id]);
    }
    for (const x of ['', '1', '2']) {
      const t = b + x, org = O[t], by = U[b + (x ? (x === '1' ? 'secretary' : 'head2') : 'finance')].id, mgr = U[b + 'owner'].id, r = ID[t] = { tag: t, org };
      const add = async (k, sql, v) => { r[k] = uuid(); tagOf.set(r[k], t); await q(sql, [r[k], org, ...v]); };
      /* a pay row can only be one from before org-items-limits.sql, so it goes in without the triggers */
      for (const m of MODS) { if (m === 'salary') await q('set local session_replication_role=replica'); await q('insert into public.org_items(org_id,key,module,data,created_by) values($1,$2,$3,$4,$5)', [org, 'k-' + m, m, { x: mark(t) }, by]); await q('set local session_replication_role=default'); }
      await add('activity', "insert into public.org_requests(id,org_id,kind,status,amount,data,created_by,changed_by) values($1,$2,'activity','approved',100,$3,$4,$4)", [{ title: mark(t), date: '2026-01-05', items: [] }, by]);
      await add('expense', "insert into public.org_requests(id,org_id,kind,status,amount,data,created_by,changed_by,activity_id) values($1,$2,'expense','submitted',10,$3,$4,$4,$5)", [{ title: mark(t), supplier: mark(t), doc_no: '1', doc_kind: 'demand', date: '2026-01-05' }, by, r.activity]);
      await add('approved', "insert into public.org_requests(id,org_id,kind,status,amount,data,created_by,changed_by) values($1,$2,'expense','approved',10,$3,$4,$4)", [{ title: mark(t), supplier: mark(t), doc_no: '2', doc_kind: 'demand', date: '2026-01-05' }, by]);
      await add('repair', "insert into public.org_requests(id,org_id,kind,status,data,created_by,changed_by,handler) values($1,$2,'repair','open',$3,$4,$4,$4)", [{ title: mark(t) }, by]);
      for (const k of ['activity', 'expense', 'approved', 'repair']) await q("insert into public.org_request_steps(request_id,by_user,action,note) values($1,$2,'submit',$3)", [r[k], by, mark(t)]);
      await add('invite', "insert into public.org_invites(id,org_id,email,role,title,perms,invited_by) values($1,$2,$3,'staff',$4,'{\"budget\":\"read\"}',$5)", [`${mark('I' + t).toLowerCase()}@test.invalid`, mark(t), mgr]);
      await q('insert into public.vault_keys(org_id,wrapped) values($1,$2)', [org, wrapped('V' + t)]);
      r.cards = {}; r.batches = {};
      for (const m of VAULT) {
        r.cards[m] = uuid(); r.batches[m] = uuid(); tagOf.set(r.cards[m], 'V' + t); tagOf.set(r.batches[m], 'V' + t);
        await q('insert into public.vault_records(id,org_id,module,body,secret,created_by,updated_by) values($1,$2,$3,$4,$4,$5,$5)', [r.cards[m], org, m, cipher('V' + t), by]);
        await q("insert into public.vault_trash(id,org_id,module,rev,body,secret,idx,nidx,created_at,updated_at,deleted_by,batch) values($1,$2,$3,1,$4,$4,'','',now(),now(),$5,$6)", [uuid(), org, m, cipher('V' + t), by, r.batches[m]]);
      }
      await q("insert into public.vault_log(org_id,module,actor,action,records,n) values($1,'payees',$2,'list',$3,1)", [org, by, [r.cards.payees]]);
      await q("insert into public.vault_erasures(org_id,module,asked_by) values($1,'fees',$2)", [org, U[b + 'owner1'].id]);
      await q("insert into public.vault_people(org_id,user_id,person) values($1,$2,$3)", [org, x === '1' ? U[b + 'teacher'].id : by, 'cnry' + t.toLowerCase()]);
      await q("insert into public.vault_people_pupils(org_id,user_id,person) values($1,$2,$3)", [org, x === '1' ? U[b + 'teacher'].id : by, 'cnry' + t.toLowerCase()]);
    }
    await q("insert into public.org_closures(org_id,org_name,status,asked_by) values($1,$2,'asked',$3)", [O[b], mark(b), U[b + 'owner1'].id]);
  }
  const far = '2099-01-01';
  await user('solo', { license: far, modules: ['vat', 'docs', 'budget'] }); await user('solo2', { license: far, modules: ['vat', 'docs', 'budget'] });
  await user('expired', { license: '2020-01-01', modules: ['vat', 'docs', 'budget'] }); await user('pending', { status: 'pending' }); await user('shut', { status: 'blocked', license: far, modules: ['vat'] });
  await user('admin1', { sys: 'admin', factor: 1 }); await q("insert into auth.mfa_factors(user_id,status) values($1,'verified')", [U.admin1.id]); await user('admin', { sys: 'admin', two: 1 });
  U.visitor = { name: 'visitor' };
  /* what every person keeps for themselves */
  for (const u of Object.values(U).filter(x => x.id)) {
    const r = ID[u.name] = { session: uuid(), draft: uuid() }, m = mark('U' + u.name); tagOf.set(r.session, 'U' + u.name); tagOf.set(r.draft, 'U' + u.name);
    await q("insert into auth.sessions(id,user_id,user_agent,ip) values($1,$2,$3,'203.0.113.5')", [r.session, u.id, m]);
    await q("insert into public.items(user_id,key,kind,ts,data) values($1,'k','task',1,$2)", [u.id, { x: m }]);
    await q('insert into public.activity_log(user_id,action,detail) values($1,$2,$2)', [u.id, m]); await q("insert into public.support_messages(user_id,topic,body) values($1,'idea',$2)", [u.id, m]);
    await q('insert into public.deletion_requests(user_id) values($1)', [u.id]); await q('insert into public.setup_requests(user_id,institutions) values($1,$2)', [u.id, JSON.stringify([{ name: m }])]);
    await q('insert into public.mail_boxes(user_id,inst,code,senders) values($1,$2,$3,$4)', [u.id, '', crypto.randomBytes(10).toString('hex'), [`${m.toLowerCase()}@test.invalid`]]);
    await q("insert into public.mail_drafts(id,user_id,kind,mark,data) values($1,$2,'doc',$3,$4)", [r.draft, u.id, crypto.randomBytes(32).toString('hex'), { subject: m }]);
    await q('insert into public.task_reminders(user_id,key,due) values($1,$2,current_date)', [u.id, m]); await q("insert into public.signin_log(user_id,kind,agent) values($1,'signin',$2)", [u.id, m]);
  }
}

/* what a person may meet of the marks, written by hand and not taken from the functions that are tested.
   A, A1: rows of the organization. VA1: its encrypted cards. NA1: the names of who works there. Uname: what is private */
function allowed(u) {
  const own = ['U' + u.name, tagOf.get(u.id), 'mail:u' + String(u.name).toLowerCase()], b = u.body, one = t => [t, 'V' + t, 'N' + t, 'mail:i' + t.toLowerCase()];
  if (!b || u.gone || u.until < 0 || (u.role === 'manager' && !u.two)) return [...own, ...(b && !u.gone ? ['member'] : [])];
  if (u.at === '') return [...own, ...one(b), ...one(b + '1'), ...one(b + '2'), 'staff'];
  return [...own, ...one(b + u.at), 'N' + b, 'staff', 'parent'];
}
const mails = u => Object.values(U).filter(x => x.id && x.body === u.body && x.body).map(x => 'mail:u' + x.name.toLowerCase());

/* Arguments. An id is tried with every id there is of the other side, and with the caller's own next to it */
const other = u => (u.body === 'B' ? 'A' : 'B');
function pool(u) {
  const f = other(u), at = x => [O[x], ...['activity', 'expense', 'approved', 'repair', 'invite'].map(k => ID[x][k]), ID[x].cards.payees, ID[x].batches.payees, ID[x].batches.schedule];
  const foreign = [O[f], ...at(f + '1'), U[f + 'head'].id, U[f + 'secretary'].id, U[f + 'owner'].id, ID[f + 'secretary'].session, ID[f + 'secretary'].draft, U[u.name === 'solo2' ? 'solo' : 'solo2'].id];
  const mine = u.body ? [O[u.body], ...at(u.body + (u.at || '1')), U[u.body + 'secretary'].id, u.id] : u.id ? [u.id] : [];
  /* the sister institution is foreign to whoever works in one institution */
  if (u.body && u.at) foreign.push(...at(u.body + (u.at === '1' ? '2' : '1')), O[u.body]);
  return { foreign, mine: mine.filter(x => !foreign.includes(x)), f };
}
const sure = { bigint: ['1'], integer: ['1'], boolean: ['true'], date: [null], 'integer[]': [null] };
function values(fn, name, type, u, P) {
  const f = P.f, h = u.body ? u.body + (u.at || '1') : f + '1', orgs = [O[f], O[f + '1'], ...(u.body ? [O[u.body], O[u.body + '1'], O[u.body + '2']] : [])];
  /* save_once() calls other functions by the name in `what`: each of them, with every body */
  if (fn === 'save_once') return name === 'save_id' ? [uuid()] : name === 'what' ? ['request', 'institution', 'invite', 'org', 'support'] :
    orgs.map(o => ({ org: o, req_kind: values('req_save', 'req_kind', 'text', u, P)[0], d: values('req_save', 'd', 'jsonb', u, P)[0], send: true, owner_id: o, org_parent: o, target: o, org_name: 'xxx', org_code: '55', org_reg_no: '5',
      org_kind: 'institution', mods: ['budget'], to_email: 'new@test.invalid', new_role: 'staff', new_title: 'x', new_perms: { budget: 'read' }, until: null, max_inst: 1, max_memb: 1, is_active: true, topic: 'x', body: 'x' }));
  if (type === 'uuid') {
    if (fn.startsWith('vault_') && name === 'target' || fn === 'req_save' && name === 'org' || /^(org_|leave_|identify)/.test(fn) && name !== 'member' && name !== 'invite') return orgs;
    if (fn === 'req_save') return [null, ID[f + '1'].expense, ID[f + '1'].repair, ID[h].expense];
    return [...P.foreign, ...P.mine];
  }
  if (type === 'uuid[]') return [[ID[f + '1'].cards.payees, ID[h].cards.payees], [ID[f + '1'].cards.pupils]];
  if (type === 'jsonb') return { new_perms: [{ budget: 'read' }], extra: [{ paid_on: '2026-01-06', invoice_no: '5', handler: U[f + '1secretary'] ? U[f + '1secretary'].id : U[f + 'secretary'].id }], insts: [[{ code: '12', name: 'x' }]], item_data: [{}], msg: [{ subject: 'x' }],
    d: [{ title: 'x', supplier: 'x', amount: '5', date: '2026-01-05', doc_kind: 'invoice', pay_to: 'supplier', doc_no: '9', activity: ID[f + '1'].activity, items: [{ name: 'x', plan: '5', qty: '1' }] }, { title: 'x', supplier: 'x', amount: '5', date: '2026-01-05', doc_kind: 'invoice', pay_to: 'supplier', doc_no: '9', file_hash: 'a'.repeat(64), items: [{ name: 'x', plan: '5', qty: '1' }] }],
    rows_in: [[{ id: ID[f + '1'].cards.payees, rev: 1, body: cipher('X'), secret: cipher('X') }], [{ id: uuid(), body: cipher('X'), secret: cipher('X') }]] }[name];
  if (type === 'text[]') return { box_senders: [['x@test.invalid']], mods: [['budget']], blocked: [['print']], idxs: [[]], nidxs: [[]] }[name];
  if (type !== 'text') return sure[type];
  if (name === 'mod') return fn === 'req_list' ? REQ : /^vault_erase/.test(fn) ? ['', 'fees', 'pupils'] : ['payees', 'pupils', 'schedule'];
  return { gate_secret: [GATE], module_id: ['budget', 'staff'], why: ['view', 'export'], fresh: [FRESH], mark: [KEYMARK], wrapped_seen: [wrapped('V' + f + '1'), wrapped('V' + h)], was: [wrapped('V' + f + '1')], seen: [''],
    act: fn === 'req_act' ? ['approve', 'return', 'reject', 'pay', 'unpay', 'invoice', 'cancel', 'ordered', 'start', 'done', 'reopen', 'assign', 'note'] : ['senders'], step_note: ['x'], req_kind: ['expense', 'repair', 'contract', 'activity'],
    confirm_name: [mark(f), mark(f + '1'), mark(u.body || f), mark(h)], new_role: ['staff', 'manager'], new_title: ['x'], to_email: ['new@test.invalid', `${mark('Usolo2').toLowerCase()}@test.invalid`], reg_number: ['580000008', '77'], person_id: ['p1', null],
    org_name: ['xxx'], org_code: ['55'], full_name: ['x'], org_role: ['x'], phone: ['0500000000'], request_note: ['x'], box_inst: [''], amuta: [''], amuta_name: [''], code: ['77'], name: ['x'], what: ['x'], how: ['download'],
    ver: ['1.0'], screen: ['s'], place: ['p'], message: ['m'], t: ['a'], confirm_email: ['x'], new_status: ['approved'], item_key: ['x'], item_kind: ['faq'], item_status: ['x'], item_note: ['x'], pkg_name: ['x'], answer: ['x'], device_key: ['d'.repeat(64)], device_name: ['x'],
    secret: ['x'], box_code: ['0'.repeat(20)], mail_from: ['x'], org_kind: ['owner'], org_reg_no: ['5'] }[name];
}
const mix = lists => lists.reduce((a, l) => a.flatMap(x => l.map(v => [...x, v])), [[]]);

before(async () => {
  if (skip) return;
  const host = process.env.PGHOST || 'localhost'; if (!/^(localhost|127\.0\.0\.1|\/.*)$/.test(host)) throw new Error('Local databases only');
  c = new pg.Client({ host, port: +process.env.PGPORT || 5432, user: process.env.PGUSER || 'postgres', database: process.env.MOSDIT_DB || 'mosdit_test' });
  await c.connect(); await q('begin'); await world();
});
after(async () => { if (c) { await q('rollback'); await c.end(); } });

/* The functions are tried by one person of each kind. FULL=1 tries everybody, of both bodies, and takes five minutes */
const FEW = ['Aowner', 'Afinance', 'Ahead', 'Asecretary', 'Ateacher', 'Aexternal', 'Aended', 'Aremoved', 'Bhead2', 'solo', 'expired', 'visitor'];
const TRIED = few => Object.values(U).filter(u => u.name !== 'admin' && (!few || process.env.FULL || FEW.includes(u.name)));
const pattern = P => { const ids = P.foreign.concat(ID[P.f + '1'].org); return `CNRYzV?${P.f}[12]?z|CNRYzU${P.f}|` + ids.join('|'); };
let fns, tables;
/* which marks in this answer are not for this person */
const strange = (u, text, stmt, where = '') => {
  const ok = allowed(u), m = ok.includes('staff') ? mails(u) : [];
  return found(text, stmt).filter(x => { const t = x.replace(/^id:/, ''); return !ok.includes(t) && !m.includes(t)
    && !(ok.includes('member') && t === u.body + u.at && where === 'org_members')           // the row of one's own membership stays to be read
    && !(ok.includes('parent') && x === 'id:' + u.body && ['orgs', 'org_reach', 'org_access', 'org_state', 'leave_state'].includes(where)) });   // the id of the owner above, never its name
};

test('tables: nobody reads a row of the other body, or of an institution where they do not work', async () => {
  tables = (await q("select relname r from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v','m','p') order by 1")).map(x => x.r); let n = 0; const bad = [];
  for (const u of TRIED()) for (const t of tables) {
    const r = await attempt(u, `select * from public.${t}`); n++;
    if (r.code) { assert.equal(r.code, NEVER, `${u.name} ${t}: ${r.error}`); continue; }
    const s = strange(u, JSON.stringify(r.out), '', t); if (s.length) bad.push(`${u.name} reads ${t}: ${s}`);
  }
  assert.deepEqual(bad, []); console.log(`# ${n} reads of ${tables.length} tables`);
});

test('tables: nobody changes, deletes, adds or takes over a row of the other body', async () => {
  const bad = []; let n = 0;
  const cols = await q("select table_name t, column_name c, case when udt_name='inet' then 'inet' else data_type end d, is_generated g, is_identity i from information_schema.columns where table_schema='public' order by ordinal_position");
  const val = d => ({ uuid: 'gen_random_uuid()', jsonb: "'{\"x\":1}'", boolean: 'true', date: "'2001-01-01'", ARRAY: "'{}'", 'timestamp with time zone': "'2001-01-01'", text: "'changed'", inet: "'203.0.113.9'" }[d] || '7');
  for (const u of TRIED()) {
    const P = pool(u), pat = pattern(P), was = (await q('select sep.snap($1) s', [pat]))[0].s;
    const go = async (what, stmt) => { const r = await attempt(u, stmt, pat, was); n++; if (r.changed) bad.push(`${u.name} ${what}: changed ${r.changed}`); else if (r.code && r.code !== NEVER) bad.push(`${u.name} ${what}: got as far as ${r.error}`); else if (!r.code && r.n) bad.push(`${u.name} ${what}: ${r.n} rows`); };
    for (const t of tables) {
      const rows = await q(`select ctid::text x from public.${t} t where t::text ~* $1`, [pat]), my = cols.filter(x => x.t === t && x.g !== 'ALWAYS' && x.i !== 'YES'); if (!rows.length) continue;
      const at = `ctid = any (array[${rows.slice(0, 40).map(x => lit(x.x)).join(',')}]::tid[])`;
      await go('deletes from ' + t, `delete from public.${t} where ${at}`);
      for (const k of my) await go(`changes ${t}.${k.c}`, `update public.${t} set ${k.c} = ${val(k.d)} where ${at}`);
    }
    const f = P.f, to = lit(O[f + '1']), him = lit(U[f + 'secretary'].id), me = lit(u.id || uuid());
    for (const [m, w] of mix([MODS, ['', ` on conflict (org_id,key) do update set data = '{"x":1}'`]])) await go('adds to org_items ' + m, `insert into public.org_items(org_id,key,module,data) values(${to},'${w ? 'k-' + m : 'new'}','${m}','{}')${w}`);
    await go('takes over a task', `insert into public.items(user_id,key,kind,ts) values(${him},'k','task',1) on conflict (user_id,key) do update set ts = 9`); await go('adds a task', `insert into public.items(user_id,key,kind,ts) values(${him},'n','task',1)`);
    await go('hands over a task', `update public.items set user_id = ${him}, key = 'n' where user_id = ${me}`);
    if (u.org) await go('hands over a record', `update public.org_items set org_id = ${to}, key = 'n' || key where org_id = ${lit(u.org)}`);
    await go('writes in a log', `insert into public.activity_log(user_id,action) values(${him},'a')`); await go('writes to support', `insert into public.support_messages(user_id,topic,body) values(${him},'idea','x')`);
  }
  assert.deepEqual(bad, []); console.log(`# ${n} tries of writing`);
});

const done = {};                                           // function -> how many calls were not refused, by anybody
test('functions: no answer, no error and nothing left behind that belongs to the other body', async () => {
  fns = await q(`select p.proname fn, p.oid::regprocedure::text sig, coalesce((select array_agg(coalesce(p.proargnames[i], '') order by i) from generate_series(1, p.pronargs) i), '{}') names,
    coalesce((select array_agg(format_type(a, null) order by i) from unnest(p.proargtypes) with ordinality x(a, i)), '{}') types, has_function_privilege('anon', p.oid, 'execute') open
    from pg_proc p where p.pronamespace='public'::regnamespace and p.prorettype<>'trigger'::regtype and (has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('anon',p.oid,'execute')) order by 2`);
  const bad = [], missing = new Set(), codes = {}; let n = 0;
  for (const u of TRIED(1)) {
    if (process.env.SHOW) console.log(`# ${new Date().toISOString().slice(11, 19)} ${u.name} ${n} ${bad.length}`);
    const P = pool(u), pat = pattern(P), was = (await q('select sep.snap($1) s', [pat]))[0].s, gone = new Set(P.foreign);
    for (const f of fns) {
      if (!u.id && !f.open) { const r = await attempt(u, `select public.${f.fn}(${f.types.map(t => 'null::' + t).join(',')})`); if (r.code !== NEVER) bad.push(`visitor calls ${f.fn}`); n++; continue; }
      const lists = f.names.map((k, i) => { const v = values(f.fn, k, f.types[i], u, P); if (!v) missing.add(`${f.fn}(${k} ${f.types[i]})`); return v || []; });
      const ids = f.types.some(t => /^uuid|^jsonb/.test(t));
      for (const a of mix(lists)) {
        if (f.fn === 'export_account' && a[0] === u.id) continue;
        const args = a.map((v, i) => `${f.types[i] === 'jsonb' ? json(v) : lit(v)}::${f.types[i]}`).join(','), stmt = `select * from public.${f.fn}(${args})`, r = await attempt(u, stmt, pat, was); n++;
        const theirs = ids && [...gone].some(x => args.includes(x));
        if (!r.code) { done[f.fn] = (done[f.fn] || 0) + 1; } else (codes[f.fn] = codes[f.fn] || new Set()).add(r.error.slice(0, 60));
        const s = strange(u, r.code ? r.error : JSON.stringify(r.out), stmt, f.fn), short = a.map(v => tagOf.get(v) ? `<${tagOf.get(v)}>` : JSON.stringify(v)).join(', ').slice(0, 200);
        if (s.length) bad.push(`${u.name} ${f.fn}(${short}) shows ${s}`);
        if (r.changed) bad.push(`${u.name} ${f.fn}(${short}) changed ${r.changed}`);
        if (theirs && r.code && r.code !== NEVER && process.env.SHOW) console.log(`# ${u.name} ${f.fn}(${short}): ${r.error}`);
      }
    }
  }
  if (process.env.SHOW) for (const f of fns) if (!done[f.fn]) console.log(`# never answered: ${f.sig}: ${[...(codes[f.fn] || [])].join(' | ')}`);
  if (process.env.SHOW) for (const b of bad) console.log('# BAD ' + b);
  assert.deepEqual([...missing], [], 'an argument without a line in values()'); assert.deepEqual(bad, []);
  console.log(`# ${n} calls of ${fns.length} functions`);
});

/* ---------- the license: what is open in each state of it, from the data and not from the screens ---------- */
const PART = ['budget', 'expenses', 'payees', 'docs'];
/* what the license of the body leaves open, by institution. All: every module */
const STATES = {
  'in force': { sql: [], open: () => MODS },
  'its last day': { sql: ["update public.orgs set license_until = public.today_il() where id = $1"], open: () => MODS },
  'partial': { sql: ["update public.orgs set modules = '{budget,expenses,payees,docs}' where id = $1"], open: () => PART },
  'partial in one institution': { sql: ["update public.orgs set modules = '{budget,expenses,payees,docs}' where parent = $1 and code like '%1'"], open: x => x === '1' ? PART : MODS },
  'ended yesterday': { sql: ["update public.orgs set license_until = public.today_il() - 1 where id = $1"], open: () => [] },
  'never given': { sql: ["update public.orgs set license_until = null where id = $1"], open: () => [] },
  'the owner is closed': { sql: ["update public.orgs set active = false where id = $1"], open: () => [] },
  'one institution is closed': { sql: ["update public.orgs set active = false where parent = $1 and code like '%1'"], open: x => x === '1' ? [] : MODS },
};
/* {'1:budget': true}: the institution, the module, and whether writing is open. By hand, from who the person is */
function works(u, open) {
  const out = {}, p = PEOPLE[u.name.slice(1)]; if (!p || p.gone || p.until < 0 || (p.role !== 'staff' && !p.two)) return out;
  for (const x of p.at ? [p.at] : ['', '1', '2']) for (const m of open(x)) if (p.role === 'manager' || (p.perms || {})[m]) out[x + ':' + m] = p.role === 'manager' || p.role === 'staff' && p.perms[m] === 'write';
  return out;
}
test('the license of the body: every state opens what it includes to whoever works there, and nothing else', async () => {
  let n = 0;
  for (const [state, { sql, open }] of Object.entries(STATES)) {
    await q('savepoint state'); for (const x of sql) assert.ok((await c.query(x, [O.A])).rowCount, state);
    for (const u of TRIED(1).filter(x => x.body)) {
      /* the other body is not touched by the license of this one */
      const may = works(u, u.body === 'A' ? open : () => MODS), at = x => O[u.body + x], who = `${state}: ${u.name}`, direct = u.role !== 'external';
      const acc = await attempt(u, 'select org_id, module, can_write from public.org_access()'); n++;
      if (acc.code !== NEVER) assert.deepEqual(Object.fromEntries(acc.out.map(r => [tagOf.get(r.org_id).slice(1) + ':' + r.module, r.can_write]).sort()), Object.fromEntries(Object.entries(may).sort()), who);
      const rows = await attempt(u, 'select org_id, module from public.org_items');
      assert.deepEqual(rows.out.map(r => tagOf.get(r.org_id).slice(1) + ':' + r.module).sort(), direct ? Object.keys(may).sort() : [], who + ' reads org_items');
      for (const x of ['', '1', '2']) {
        for (const m of MODS) {
          const w = await attempt(u, `insert into public.org_items(org_id,key,module,data) values(${lit(at(x))},'new','${m}','{}')`), o = await attempt(u, `select key from public.org_open(${lit(at(x))}, '${m}')`); n += 2;
          assert.equal(!w.code, may[x + ':' + m] === true && m !== 'salary', `${who} writes ${m} in ${x || 'the owner'}: ${w.error}`); assert.equal(!o.code, x + ':' + m in may, `${who} opens ${m} in ${x || 'the owner'}`);
        }
        for (const m of VAULT) {
          const l = await attempt(u, `select public.vault_list('${GATE}', ${lit(at(x))}, '${m}') r`), v = await attempt(u, `select public.vault_save('${GATE}', ${lit(at(x))}, '${m}', ${lit(wrapped('V' + u.body + x))}, ${json([{ id: uuid(), body: cipher('X'), secret: cipher('X') }])}::jsonb) r`); n += 2;
          assert.equal(!l.code, !!u.two && x + ':' + m in may, `${who} lists ${m} in ${x || 'the owner'}: ${l.error}`); assert.equal(v.code !== NEVER, !!u.two && may[x + ':' + m] === true, `${who} saves ${m} in ${x || 'the owner'}: ${v.error}`);
          if (!l.code) assert.equal(l.out[0].r.rows.length, 1, who + ' ' + m);
        }
      }
      for (const m of REQ) {
        const l = await attempt(u, `select public.req_list('${m}', null) r`), txt = JSON.stringify(l.out || ''), seen = ['', '1', '2'].filter(x => txt.includes(ID[u.body + x][m === 'expenses' ? 'expense' : 'repair'])); n++;
        const mays = ['', '1', '2'].filter(x => x + ':' + m in may);
        assert.ok(seen.every(x => mays.includes(x)), `${who} sees requests of ${m} in ${seen}, may in ${mays}`); if (u.role === 'manager') assert.deepEqual(seen, mays, who + ' ' + m);
      }
      /* a person without a personal license keeps tasks only while a license of the body opens something */
      const t = await attempt(u, "insert into public.items(user_id,key,kind,ts) values(auth.uid(),'n','task',1)"); assert.equal(!t.code, Object.keys(may).length > 0, `${who} keeps a task: ${t.error}`);
      const k = await attempt(u, `insert into public.items(user_id,key,kind,ts,data) values(auth.uid(),'n','calc',1,'{"topic":"vat"}')`); assert.ok(k.code, who + ' keeps a calculation without a personal license');
    }
    await q('rollback to savepoint state');
  }
  console.log(`# ${n} checks in ${Object.keys(STATES).length} states`);
});

test('the personal license: every state opens its own modules to its owner only', async () => {
  const u = U.solo;
  const kinds = [['task', '{}', null], ['calc', '{"topic":"vat"}', 'vat'], ['calc', '{"topic":"loan"}', 'loan'], ['calc', '{"topic":"budget"}', 'budget'], ['topic', '{}', 'custom'], ['calc', '{"topic":"t-1"}', 'custom'], ['docs', '{}', 'docs'], ['calc', '{"topic":"made-up"}', 'made-up'], ['calc', '{}', '?']];
  for (const [state, set, open] of [
    ['in force', "license_until='2099-01-01', modules='{vat,loan,budget,custom,docs}'", ['vat', 'loan', 'budget', 'custom', 'docs']], ['its last day', "license_until=public.today_il(), modules='{vat}'", ['vat']],
    ['partial', "license_until='2099-01-01', modules='{vat,docs}'", ['vat', 'docs']], ['without modules', "license_until='2099-01-01', modules='{}'", []],
    ['ended yesterday', "license_until=public.today_il()-1, modules='{vat,loan,budget,custom,docs}'", null], ['never given', "license_until=null, modules='{vat}'", null],
    ['blocked', "status='blocked', license_until='2099-01-01', modules='{vat}'", null], ['waiting', "status='pending', license_until='2099-01-01', modules='{vat}'", null]]) {
    await q('savepoint state'); await q(`update public.profiles set ${set} where id=$1`, [u.id]);
    assert.equal((await attempt(u, 'select key from public.items')).out.length, open ? 1 : 0, state + ': reads');
    for (const [kind, data, m] of kinds) {
      const r = await attempt(u, `insert into public.items(user_id,key,kind,ts,data) values(auth.uid(),'n','${kind}',1,'${data}')`);
      assert.equal(!r.code, !!open && (m === null || open.includes(m)), `${state}: ${kind} ${data}: ${r.error}`);
    }
    await q('rollback to savepoint state');
  }
});

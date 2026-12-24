-- Mail that becomes a suggested task, and reminders (mail-in.sql). Runs after docs.sql, which replaced today_il by the table t.day.
\set ON_ERROR_STOP on
\o /dev/null
reset role; select set_config('request.jwt.claims','',false);
truncate t.log; truncate net.sent; delete from public.items; delete from public.activity_log;
update t.day set d='2026-12-24';
\set U '''13131313-0000-0000-0000-000000000001'''
\set V '''13131313-0000-0000-0000-000000000002'''
insert into auth.users (id, email, email_confirmed_at) values (:U,'Mail@test.invalid',now()),(:V,'other@test.invalid',now());
update public.profiles set status='approved', license_until='2027-12-31', modules='{vat}', institutions='[{"code":"123456","name":"x"}]' where id in (:U,:V);
create function t.m(n integer, extra jsonb default '{}') returns jsonb language sql as $$ select jsonb_build_object('mark',encode(sha256(n::text::bytea),'hex'),
  'from','mail@test.invalid','title','דרישה','due','2026-12-31','dates','[{"d":"2026-12-31","ctx":"עד 31/12/2026","due":5}]'::jsonb,'files',1)||extra $$;
grant execute on function t.m to anon, authenticated;
create table t.box (k text primary key, code text); grant select on t.box to anon, authenticated;

select t.be(:U);
select t.ok((public.mail_in_list()->'address')='null','not active: no address');
select t.no($$select public.mail_box_set('123456','open')$$,'not active: cannot open','mail not active');
select t.no($$select public.mail_receive('','x',t.m(1))$$,'a user cannot send mail in');
select t.be(null);
select t.no($$select public.mail_receive('','x',t.m(1))$$,'no secret in the vault: refused');
select t.no('select public.mail_in_list()','visitor: list'), t.no($$select public.mail_box_set('','open')$$,'visitor: open'), t.no('select * from public.mail_drafts','visitor: read');
reset role;
select vault.create_secret('short','mosdit_mail_in_secret'), vault.create_secret('inbox@mail.test','mosdit_mail_in_address');
select t.be(null); select t.no($$select public.mail_receive('short','x',t.m(1))$$,'a short secret is refused'); reset role;
update vault.secrets set secret=repeat('s',40) where name='mosdit_mail_in_secret';

select t.be(:U);
select t.no($$select public.mail_box_set('999999','open')$$,'institution outside the license','institution not licensed');
select public.mail_box_set('123456','open'), public.mail_box_set('','open');
select t.ok(public.mail_in_list()->>'address'='inbox@mail.test' and jsonb_array_length(public.mail_in_list()->'boxes')=2,'two addresses');
select t.ok(public.mail_in_list()->'boxes'->0->'senders'='["mail@test.invalid"]','the account''s own email is allowed from the start');
select t.no($$select public.mail_box_set('123456','senders','{@gmail.com}')$$,'a public mail service','too wide'), t.no($$select public.mail_box_set('123456','senders','{"a b@x.il"}')$$,'bad address','bad senders'),
       t.no($$select public.mail_box_set('123456','senders','{}')$$,'no senders','bad senders'), t.no($$select public.mail_box_set('1','senders','{a@x.il}')$$,'senders of another institution','not licensed'),
       t.no('select code from public.mail_boxes','direct read'), t.no('select public.mail_in_clean()','clean'), t.no('select public.send_task_reminders()','reminders');
reset role; insert into t.box select case inst when '' then 'all' else 'inst' end, code from public.mail_boxes;

select t.be(null);
select t.no($$select public.mail_receive(repeat('x',40),(select code from t.box where k='inst'),t.m(1))$$,'wrong secret');
select t.ok(public.mail_receive(repeat('s',40),'00000000000000000000',t.m(1))='unknown','wrong code');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(1,'{"from":"thief@test.invalid"}'))='sender','a stranger');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(1,'{"from":""}'))='sender','a sender that was not verified');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(1))='ok','an allowed sender');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(1))='dup','the same message again');
select t.ok(public.mail_receive(repeat('s',40),(select upper(code) from t.box where k='all'),t.m(1))='ok','the same message to another address');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(2,'{"dates":{"a":1},"due":"x","files":"many","title":null}'))='ok','broken details do not stop a message');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(3,'{"from":"forwarding-noreply@google.com","link":"https://evil.test/https://mail.google.com/"}'))='sender','a false confirmation link');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(3,'{"from":"forwarding-noreply@google.com","link":"https://mail-settings.google.com/mail/vf-x"}'))='ok','the confirmation of Gmail');
select t.no($$select public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),'{"from":"mail@test.invalid"}')$$,'no fingerprint','bad message');

reset role; update public.mail_boxes set senders='{@education.test}' where user_id=:U and inst=''; select t.be(null);
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='all'),t.m(9,'{"from":"a@education.test@evil.test"}'))='sender','two domains in one address');
reset role; update public.mail_boxes set senders='{mail@test.invalid}' where user_id=:U and inst=''; update public.profiles set email=null where id=:V;
select t.be(:V); select public.mail_box_set('','open'); reset role; insert into t.box select 'none',code from public.mail_boxes where user_id=:V; select t.be(null);
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='none'),t.m(9))='sender','an account without an email: nobody is allowed yet');
select t.be(:V);
select t.no($$do $q$ begin for n in 1..51 loop perform public.mail_box_set('','senders',array['a'||n||'@x.test']); end loop; end $q$ $$,'changing the list without an end','request limit');
select public.mail_box_set('','close'); reset role; update public.profiles set email='other@test.invalid' where id=:V;
select t.be(:V);
select t.ok(public.mail_in_list()->'drafts'='[]' and public.mail_in_list()->'boxes'='[]','another user sees nothing');
reset role; insert into t.box select 'draft',id::text from public.mail_drafts where data->>'title'='דרישה' and inst='123456' and kind='doc';
select t.be(:V); select public.mail_draft_done((select code::uuid from t.box where k='draft'));
select t.be(:U);
select t.ok(jsonb_array_length(public.mail_in_list()->'drafts')=4,'four suggestions, and another user could not close one');
select t.ok((select count(*)=1 from jsonb_array_elements(public.mail_in_list()->'drafts') x where x->>'kind'='confirm' and x ? 'link'),'one confirmation');
select public.mail_draft_done((select code::uuid from t.box where k='draft'));
select t.ok(jsonb_array_length(public.mail_in_list()->'drafts')=3,'decided: gone from the list');
reset role;
select t.ok((select data='{}' and not open from public.mail_drafts where id=(select code::uuid from t.box where k='draft')),'its content was removed');
select t.ok((select count(*)=4 from public.activity_log where action='מייל לא נקלט' and user_id=:U) and not exists (select 1 from public.activity_log where detail like '%thief%' or detail like '%דרישה%'),'refusals are in the journal, without content');
select t.be(null);
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(1))='dup','a decided message does not come back');
select t.be(:U); select public.mail_box_set('123456','senders','{@education.test,MAIL@test.invalid}'), public.mail_box_set('','open'); select t.be(null);
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(4,'{"from":"a@education.test"}'))='ok','a whole domain');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(5,'{"from":"a@sub.education.test"}'))='sender','not a subdomain');
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='all'),t.m(6))='unknown','a replaced code stops at once');
reset role; update public.profiles set institutions='[]' where id=:U; select t.be(null);
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(7))='closed','institution left the license');
reset role; update public.profiles set institutions='[{"code":"123456","name":"x"}]', license_until='2026-12-01' where id=:U; select t.be(null);
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(7))='closed','license ended');
reset role; update public.profiles set license_until='2027-12-31' where id=:U;
insert into public.mail_drafts(user_id,inst,kind,mark) select :U,'','doc',encode(sha256(('f'||n)::bytea),'hex') from generate_series(1,100) n; select t.be(null);
select t.ok(public.mail_receive(repeat('s',40),(select code from t.box where k='inst'),t.m(8))='limit','daily limit');
reset role; delete from public.mail_drafts where data='{}' and open;
update public.mail_drafts set created_at=now()-interval '31 days' where open; select public.mail_in_clean();
select t.ok((select count(*)>0 and bool_and(not open and data='{}') from public.mail_drafts),'old suggestions are emptied');

-- reminders
insert into public.items(user_id,key,kind,ts,data) values (:U,'a','task',1,'{"name":"סודי","due":"2026-12-27","remind":3}'),(:U,'b','task',1,'{"name":"x","due":"2026-12-28","remind":3}'),
 (:U,'c','task',1,'{"name":"x","due":"2026-12-25","remind":3,"done":true}'),(:U,'d','task',1,'{"name":"x","due":"2026-12-25"}'),(:U,'e','task',1,'{"name":"x","due":"2027-02-30","remind":3}'),(:U,'f','task',1,'{"name":"x","due":"2026-12-20","remind":3}');
select t.ok(public.send_task_reminders()=1,'one email');
select t.ok((select body->>'htmlContent' like '%27/12/2026%' and body->>'htmlContent' not like '%28/12/2026%' and body::text not like '%סודי%' and body->>'subject' like '%משימה אחת%' from net.sent),'only the near date, without the name');
select t.ok(public.send_task_reminders()=0,'once for each date');
update t.day set d='2026-12-26'; select t.ok(public.send_task_reminders()=0,'not on Saturday');
update t.day set d='2026-12-27'; select t.ok(public.send_task_reminders()=1,'caught on Sunday');
update public.items set data=data||'{"due":"2026-12-29"}' where key='a'; select t.ok(public.send_task_reminders()=1,'the date moved: a new reminder');
select t.be(:U);
select t.ok(public.export_account()->'mail'->'addresses'->0 ? 'senders' and position((select code from t.box where k='inst') in public.export_account()::text)=0,'the export has the addresses, without the code');
select public.delete_my_data(); reset role;
select t.ok(not exists (select 1 from public.mail_boxes where user_id=:U) and not exists (select 1 from public.mail_drafts where user_id=:U),'delete my data');
\o
select 'mail: ' || count(*) || ' checks passed' from t.log;

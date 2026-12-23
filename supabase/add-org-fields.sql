-- מוסדית: add organization, role and mobile phone to join requests.
-- Run once in Supabase > SQL Editor. Safe to run again.


alter table public.profiles add column if not exists notify_requests boolean not null default true;
alter table public.profiles add column if not exists org_name text not null default '';
alter table public.profiles add column if not exists org_role text not null default '';
alter table public.profiles add column if not exists phone    text not null default '';


create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, request_note, org_name, org_role, phone)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 100),
    left(coalesce(new.raw_user_meta_data->>'request_note', ''), 500),
    left(coalesce(new.raw_user_meta_data->>'org_name', ''), 120),
    left(coalesce(new.raw_user_meta_data->>'org_role', ''), 80),
    left(regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '[^0-9+]', '', 'g'), 16)
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop function if exists public.admin_list_users();
create or replace function public.admin_list_users()
returns table (id uuid, email text, full_name text, request_note text, org_name text, org_role text, phone text,
               status text, role text,
               created_at timestamptz, approved_at timestamptz, last_sign_in_at timestamptz, items bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admin with two-factor required' using errcode = '42501';
  end if;
  return query
    select p.id, p.email, p.full_name, p.request_note, p.org_name, p.org_role, p.phone, p.status, p.role,
           p.created_at, p.approved_at, u.last_sign_in_at,
           (select count(*) from public.items i where i.user_id = p.id)
    from public.profiles p
    left join auth.users u on u.id = p.id
    order by (p.status = 'pending') desc, p.created_at desc;
end $$;

revoke all on function public.admin_list_users() from public, anon;
revoke all on function public.admin_set_status(uuid, text) from public, anon;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.notify_admin_new_request(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p        public.profiles%rowtype;
  api_key  text;
  sender   text;
  site     text;
  admins   jsonb;
  html     text;
begin
  select * into p from public.profiles where id = uid for update;
  if not found or p.status <> 'pending' or p.notified_at is not null then return; end if;

  -- flood guard
  if (select count(*) from public.profiles where notified_at > now() - interval '1 hour') >= 20 then return; end if;

  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'cnet_brevo_api_key';
  select decrypted_secret into sender  from vault.decrypted_secrets where name = 'cnet_notify_sender';
  select decrypted_secret into site    from vault.decrypted_secrets where name = 'cnet_site_url';
  if coalesce(api_key,'') = '' or coalesce(sender,'') = '' then return; end if;

  select jsonb_agg(jsonb_build_object('email', email)) into admins
    from public.profiles where role = 'admin' and status = 'approved' and notify_requests and email is not null;
  if admins is null then return; end if;

  html := '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">'
       || '<h2 style="color:#0e1726">בקשת הצטרפות חדשה למוסדית</h2>'
       || '<p><b>שם:</b> '   || public.html_escape(nullif(p.full_name,'')) || '</p>'
       || '<p><b>ארגון:</b> ' || public.html_escape(nullif(p.org_name,'')) || '</p>'
       || '<p><b>תפקיד:</b> ' || public.html_escape(nullif(p.org_role,'')) || '</p>'
       || '<p><b>אימייל:</b> <span dir="ltr">' || public.html_escape(p.email) || '</span></p>'
       || '<p><b>נייד:</b> <span dir="ltr">' || public.html_escape(nullif(p.phone,'')) || '</span></p>'
       || case when p.request_note <> '' then '<p><b>סיבה:</b> ' || public.html_escape(p.request_note) || '</p>' else '' end
       || '<p><b>נרשם:</b> ' || to_char(p.created_at at time zone 'Asia/Jerusalem', 'DD/MM/YYYY HH24:MI') || '</p>'
       || case when coalesce(site,'') <> '' then
            '<p><a href="' || public.html_escape(site) || '#admin" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">לעמוד הניהול</a></p>'
          else '' end
       || '<p style="color:#666;font-size:13px">הבקשה ממתינה לאישור שלך. עד שתאשר, אין לחשבון גישה לנתונים.</p></div>';

  perform net.http_post(
    url     := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', api_key, 'Content-Type', 'application/json', 'Accept', 'application/json'),
    body    := jsonb_build_object(
                 'sender',      jsonb_build_object('name', 'מוסדית', 'email', sender),
                 'to',          admins,
                 'subject',     'בקשת הצטרפות חדשה למוסדית: ' || coalesce(nullif(p.full_name,''), p.email),
                 'htmlContent', html)
  );
  update public.profiles set notified_at = now() where id = uid;
exception when others then
  -- never let a notification problem block a sign-up
  raise warning 'Mosdit notification failed: %', sqlerrm;
end $$;

-- Turns on the "new join request" email. Run once, after schema.sql.
-- Replace the two values in the lines marked <<< , then: SQL Editor > New query > paste > Run.
-- Running it again replaces the old values (for example a new API key).

do $$
declare
  vals text[][] := array[
    array['cnet_brevo_api_key', 'xkeysib-PASTE-YOUR-BREVO-API-KEY'],   -- <<< Brevo API key (SMTP & API > API Keys)
    array['cnet_notify_sender', 'sender@example.com'],                 -- <<< the sender address you verified in Brevo
    array['cnet_site_url',      'https://salul-il.github.io/']        -- your site address (already filled in)
  ];
  i int; sid uuid;
begin
  for i in 1 .. array_length(vals, 1) loop
    select id into sid from vault.secrets where name = vals[i][1];
    if sid is null then
      perform vault.create_secret(vals[i][2], vals[i][1]);
    else
      perform vault.update_secret(sid, vals[i][2]);
    end if;
  end loop;
end $$;

-- Check: three rows (the values stay hidden).
select name, updated_at from vault.secrets where name like 'cnet_%' order by name;

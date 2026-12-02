-- =====================================================================
-- Workforce Learning Center: "Email me my results"
-- Runs on the Hub project (myisncufxcpeqyuohroq). Safe to run twice.
--
-- 1. The visitor ticks nothing by default. They type an email and press
--    "Email me my results". submit_workforce_results() checks and saves it
--    and returns a one-time token.
-- 2. The page hands that token to the workforce-results Edge Function,
--    which sends the visitor their results (and a note to Connie), once.
-- 3. Connie sees every request in My Business Hub → Workforce results.
-- =====================================================================

create table if not exists public.workforce_leads (
  id               uuid primary key default gen_random_uuid(),
  token            uuid not null unique default gen_random_uuid(),
  ref              text not null unique,
  created_at       timestamptz not null default now(),
  email            text not null,
  name             text,
  business         text,
  phone            text,
  wants_newsletter boolean not null default false,
  wants_call       boolean not null default false,
  results          jsonb not null,
  email_status     text not null default 'pending'
                   check (email_status in ('pending','sending','sent','failed')),
  email_error      text,
  status           text not null default 'new'
                   check (status in ('new','reviewed','contacted','archived')),
  notes            text
);
create index if not exists workforce_leads_email_created on public.workforce_leads (email, created_at desc);
create index if not exists workforce_leads_created on public.workforce_leads (created_at desc);

alter table public.workforce_leads enable row level security;
revoke all on public.workforce_leads from anon, authenticated;
grant select on public.workforce_leads to authenticated;
grant update (status, notes) on public.workforce_leads to authenticated;

drop policy if exists workforce_leads_owner_read on public.workforce_leads;
create policy workforce_leads_owner_read on public.workforce_leads
  for select to authenticated using (public.is_owner());
drop policy if exists workforce_leads_owner_update on public.workforce_leads;
create policy workforce_leads_owner_update on public.workforce_leads
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

create or replace function public.submit_workforce_results(
  p_email      text,
  p_results    jsonb,
  p_name       text    default null,
  p_business   text    default null,
  p_phone      text    default null,
  p_newsletter boolean default false,
  p_call       boolean default false,
  p_trap       text    default null,
  p_elapsed_ms integer default 0)
returns json
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_email text := lower(trim(coalesce(p_email,'')));
  v_phone text := trim(coalesce(p_phone,''));
  v_ref   text;
  v_token uuid;
  s       jsonb;
  l       jsonb;
begin
  -- spam: the hidden field must be empty, and a person takes a few seconds
  if coalesce(p_trap,'') <> '' or coalesce(p_elapsed_ms,0) < 3000 then
    return json_build_object('ok', false, 'error', 'Please try again.');
  end if;

  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' or length(v_email) > 200 then
    raise exception 'Please enter a valid email address.';
  end if;
  if v_phone <> '' and v_phone !~ '^[0-9 ()+.\-]{7,30}$' then
    raise exception 'Please check the phone number, or leave it blank.';
  end if;

  -- results: 1–12 sections of { title, lines[] } — plain text only
  if jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) < 1 then
    raise exception 'Run at least one calculator first, then email your results.';
  end if;
  if jsonb_array_length(p_results) > 12 or length(p_results::text) > 16000 then
    raise exception 'Those results are too long to email.';
  end if;
  for s in select * from jsonb_array_elements(p_results) loop
    if jsonb_typeof(s) <> 'object' or jsonb_typeof(s->'title') <> 'string'
       or length(s->>'title') > 120 or jsonb_typeof(s->'lines') <> 'array'
       or jsonb_array_length(s->'lines') > 40 then
      raise exception 'Those results do not look right. Please refresh the page and try again.';
    end if;
    for l in select * from jsonb_array_elements(s->'lines') loop
      if jsonb_typeof(l) <> 'string' or length(l #>> '{}') > 400 then
        raise exception 'Those results do not look right. Please refresh the page and try again.';
      end if;
    end loop;
  end loop;

  -- limits: 3 an hour / 6 a day per address, 60 an hour for everyone
  if (select count(*) from public.workforce_leads
        where email = v_email and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.workforce_leads
        where email = v_email and created_at > now() - interval '1 day') >= 6
     or (select count(*) from public.workforce_leads
        where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'We have sent several emails in a short time. Please try again later.';
  end if;

  v_ref := 'WFR-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));

  insert into public.workforce_leads
    (ref, email, name, business, phone, wants_newsletter, wants_call, results)
  values
    (v_ref, v_email,
     nullif(left(trim(coalesce(p_name,'')),120),''),
     nullif(left(trim(coalesce(p_business,'')),160),''),
     nullif(v_phone,''),
     coalesce(p_newsletter,false), coalesce(p_call,false), p_results)
  returning token into v_token;

  return json_build_object('ok', true, 'ref', v_ref, 'token', v_token);
end $$;

revoke all on function public.submit_workforce_results(text,jsonb,text,text,text,boolean,boolean,text,integer) from public;
grant execute on function public.submit_workforce_results(text,jsonb,text,text,text,boolean,boolean,text,integer) to anon, authenticated;

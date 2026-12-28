-- Estado en vivo de las impresoras. Lo escribe el agente del taller
-- (apps/agente) con una clave propia, que solo sirve para esto.

create table public.printer_status (
  printer_id uuid primary key references public.printers (id) on delete cascade,
  state text not null
    check (state in ('offline', 'idle', 'printing', 'paused', 'finished', 'error')),
  file_name text,
  progress smallint check (progress between 0 and 100),
  remaining_seconds integer check (remaining_seconds >= 0),
  updated_at timestamptz not null default now()
);
alter table public.printer_status enable row level security;
create policy printer_status_read
  on public.printer_status for select to authenticated using (true);
revoke all on public.printer_status from anon, authenticated;
grant select on public.printer_status to authenticated;

-- Hash SHA-256 de cada clave de agente. Sin políticas: solo service role.
create table public.printer_agents (
  token_hash text primary key,
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.printer_agents enable row level security;
revoke all on public.printer_agents from anon, authenticated;

-- p_rows: [{printer, state, file_name, progress, remaining_seconds}],
-- donde "printer" es printers.name.
create or replace function public.report_printer_status(p_token text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not exists (
    select 1 from public.printer_agents
    where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  ) then
    raise exception 'Clave de agente inválida';
  end if;

  insert into public.printer_status as s
    (printer_id, state, file_name, progress, remaining_seconds, updated_at)
  select p.id, r.state, r.file_name, r.progress, r.remaining_seconds, now()
  from jsonb_to_recordset(p_rows) as r(
    printer text, state text, file_name text,
    progress smallint, remaining_seconds integer)
  join public.printers p on p.name = r.printer
  on conflict (printer_id) do update set
    state = excluded.state,
    file_name = excluded.file_name,
    progress = excluded.progress,
    remaining_seconds = excluded.remaining_seconds,
    updated_at = excluded.updated_at;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.report_printer_status(text, jsonb) from public;
grant execute on function public.report_printer_status(text, jsonb) to anon;

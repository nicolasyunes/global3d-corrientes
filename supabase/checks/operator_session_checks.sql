-- Verificación del pase de operador: migración + chequeos en UNA transacción.
-- Termina siempre en error a propósito (rollback).

-- Pase de operador, etapa 1 (convivencia): el PIN entrega un pase que la base
-- verifica. Sin pase todavía se deja pasar (lo exige la etapa 2).
-- Spec: docs/superpowers/specs/2026-12-14-pase-de-operador-design.md

create table public.operator_sessions (
  token_hash bytea primary key,
  operator_id uuid not null references public.operators (id) on delete cascade,
  user_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table public.operator_pin_attempts (
  operator_id uuid primary key references public.operators (id) on delete cascade,
  failed int not null default 0,
  locked_until timestamptz
);
alter table public.operator_sessions enable row level security;
alter table public.operator_pin_attempts enable row level security;
revoke all on public.operator_sessions, public.operator_pin_attempts from anon, authenticated;

-- El pase que vino en el pedido, hasheado (null si no vino).
create or replace function public._operator_token_hash()
returns bytea language sql stable set search_path = '' as $$
  select extensions.digest(t, 'sha256')
  from (select nullif(nullif(current_setting('request.headers', true), '')::json
                 ->> 'x-operator-token', '') as t) h
  where t is not null
$$;

-- No devuelve errores por PIN mal: así el contador de fallos queda guardado.
create or replace function public.operator_login(p_operator uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_locked timestamptz;
  v_failed int;
  v_token text;
begin
  if auth.uid() is null
     or not exists (select 1 from public.operators where id = p_operator and active) then
    return jsonb_build_object('ok', false);
  end if;
  insert into public.operator_pin_attempts (operator_id) values (p_operator)
    on conflict (operator_id) do nothing;
  select locked_until, failed into v_locked, v_failed
    from public.operator_pin_attempts where operator_id = p_operator for update;
  if v_locked > now() then
    return jsonb_build_object('ok', false,
      'locked_seconds', ceil(extract(epoch from v_locked - now()))::int);
  end if;
  if not exists (select 1 from public.operators
                 where id = p_operator and pin_hash = extensions.crypt(p_pin, pin_hash)) then
    v_failed := v_failed + 1;
    update public.operator_pin_attempts
      set failed = case when v_failed >= 5 then 0 else v_failed end,
          locked_until = case when v_failed >= 5 then now() + interval '5 minutes' end
      where operator_id = p_operator;
    return jsonb_build_object('ok', false,
      'locked_seconds', case when v_failed >= 5 then 300 end);
  end if;
  update public.operator_pin_attempts set failed = 0, locked_until = null
    where operator_id = p_operator;
  delete from public.operator_sessions where expires_at < now();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.operator_sessions (token_hash, operator_id, user_id, expires_at)
    values (extensions.digest(v_token, 'sha256'), p_operator, auth.uid(),
            now() + interval '30 minutes');
  return jsonb_build_object('ok', true, 'token', v_token);
end;
$$;

create or replace function public.operator_touch()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.operator_sessions set expires_at = now() + interval '30 minutes'
    where token_hash = public._operator_token_hash()
      and user_id = auth.uid() and expires_at > now();
  return found;
end;
$$;

create or replace function public.operator_logout()
returns void language sql security definer set search_path = '' as $$
  delete from public.operator_sessions
   where token_hash = public._operator_token_hash() and user_id = auth.uid();
$$;

create or replace function public._require_session(p_operator uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_hash bytea;
begin
  -- El servidor (service_role) y el editor SQL no usan pase.
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', '')
     <> 'authenticated' then
    return;
  end if;
  v_hash := public._operator_token_hash();
  if v_hash is null then
    return; -- etapa 1: front anterior, sin pase
  end if;
  if not exists (select 1 from public.operator_sessions s
                 where s.token_hash = v_hash and s.operator_id = p_operator
                   and s.user_id = auth.uid() and s.expires_at > now()) then
    raise exception 'Poné tu PIN de nuevo (sesión de operador vencida)';
  end if;
end;
$$;

revoke execute on function public._operator_token_hash() from public, anon, authenticated;
revoke execute on function
  public.operator_login(uuid, text), public.operator_touch(), public.operator_logout(),
  public._require_session(uuid)
  from public, anon;
-- _require_session: increment_task es security invoker y la llama como authenticated.
grant execute on function
  public.operator_login(uuid, text), public.operator_touch(), public.operator_logout(),
  public._require_session(uuid)
  to authenticated;

-- Agrega el control al comienzo de cada función, sobre su definición actual.
do $do$
declare
  r record;
  v_def text;
  v_new text;
begin
  for r in
    select p.oid, f.name, f.arg, l.lanname
    from (values
      ('adjust_filament','p_operator'), ('create_sale','p_operator'),
      ('edit_sale','p_operator'), ('increment_task','p_operator'),
      ('list_product_log','p_operator'), ('log_order_event','p_operator'),
      ('move_filament','p_operator'), ('move_product_stock','p_operator'),
      ('register_order_payment','p_operator'), ('register_task_failure','p_operator'),
      ('resolve_stock_count','p_operator'), ('sell_filament','p_operator'),
      ('submit_stock_count','p_operator'), ('take_filament','p_operator'),
      ('void_filament_sale','p_operator'), ('void_order_payment','p_operator'),
      ('void_sale','p_operator'), ('register_cash_count','p_operator'),
      ('register_cash_movement','p_operator'), ('void_cash_count','p_operator'),
      ('void_cash_movement','p_operator'), ('create_operator','p_admin'),
      ('set_operator_pin','p_admin'), ('set_operator_products','p_admin')
    ) f(name, arg)
    left join pg_catalog.pg_proc p
      on p.proname = f.name and p.pronamespace = 'public'::regnamespace
    left join pg_catalog.pg_language l on l.oid = p.prolang
  loop
    if r.oid is null then
      raise exception 'No existe la función %', r.name;
    end if;
    v_def := pg_catalog.pg_get_functiondef(r.oid);
    if r.lanname = 'plpgsql' then
      -- create_operator: el primer operador se crea sin admin.
      v_new := regexp_replace(v_def, '(\mAS \$function\$.*?\n\s*begin\M)',
        case when r.name = 'create_operator'
          then E'\\1\n  if p_admin is not null then perform public._require_session(p_admin); end if;'
          else E'\\1\n  perform public._require_session(' || r.arg || ');' end, 'i');
    else
      v_new := regexp_replace(v_def, '(\mAS \$function\$)',
        E'\\1\n  select public._require_session(' || r.arg || ');', 'i');
    end if;
    if v_new = v_def then
      raise exception 'No se pudo agregar el control en %', r.name;
    end if;
    execute v_new;
  end loop;
end;
$do$;

-- La app solo lee estas tablas: se escriben únicamente con funciones.
revoke insert, update, delete on public.transactions, public.filament_movements
  from anon, authenticated;

do $$
declare
  v_admin uuid; v_op uuid; v_tok text; v_res jsonb; v_failed boolean; v_n int;
  v_uid uuid := gen_random_uuid();
begin
  -- Operadores de prueba con PIN conocido (se deshacen con el rollback).
  insert into public.operators (name, initials, color, role, pin_hash)
    values ('Prueba Admin','PA','#000000','admin', extensions.crypt('1111', extensions.gen_salt('bf')))
    returning id into v_admin;
  insert into public.operators (name, initials, color, role, pin_hash)
    values ('Prueba Op','PO','#000000','operator', extensions.crypt('2222', extensions.gen_salt('bf')))
    returning id into v_op;
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role','authenticated')::text, true);
  perform set_config('request.headers', '{}', true);

  -- 1. Todas las funciones quedaron con el control.
  select count(*) into v_n from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname <> '_require_session'
      and p.prosrc like '%_require_session(%';
  assert v_n = 24, format('1: 24 funciones con control, dio %s', v_n);

  -- 2. PIN mal y bien.
  v_res := public.operator_login(v_op, '0000');
  assert not (v_res->>'ok')::boolean, '2a: entró con PIN mal';
  v_res := public.operator_login(v_op, '2222');
  assert (v_res->>'ok')::boolean, '2b: no entró con PIN bien';
  v_tok := v_res->>'token';

  -- 3. Sin pase (front anterior) se deja pasar.
  perform public.register_cash_movement('expense', 1, 'x', v_admin);

  -- 4. Con pase de un operador no se puede actuar como admin.
  perform set_config('request.headers', json_build_object('x-operator-token', v_tok)::text, true);
  v_failed := false;
  begin perform public.register_cash_movement('expense', 1, 'x', v_admin);
  exception when others then v_failed := sqlerrm like 'Poné tu PIN%'; end;
  assert v_failed, '4a: usó el id de otro';
  perform public.register_cash_movement('expense', 1, 'x', v_op);
  perform public.log_order_event(gen_random_uuid(), v_op, 'edited', 'x');
  v_failed := false;
  begin perform public.log_order_event(gen_random_uuid(), v_admin, 'edited', 'x');
  exception when others then v_failed := sqlerrm like 'Poné tu PIN%'; end;
  assert v_failed, '4b: función SQL sin control';
  assert public.operator_touch(), '4c: no renovó';

  -- 5. Vencido y cerrado dejan de valer.
  update public.operator_sessions set expires_at = now() - interval '1 second';
  v_failed := false;
  begin perform public.register_cash_movement('expense', 1, 'x', v_op);
  exception when others then v_failed := true; end;
  assert v_failed, '5a: pase vencido';
  assert not public.operator_touch(), '5b: renovó un vencido';

  -- 6. Cinco fallos bloquean, incluso con el PIN correcto.
  for i in 1..5 loop v_res := public.operator_login(v_admin, '0000'); end loop;
  assert (v_res->>'locked_seconds')::int = 300, '6a: no bloqueó';
  v_res := public.operator_login(v_admin, '1111');
  assert not (v_res->>'ok')::boolean, '6b: entró bloqueado';

  -- 7. service_role no necesita pase.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform public.register_cash_movement('expense', 1, 'x', v_admin);

  -- 8. Permisos.
  assert not has_table_privilege('authenticated','public.transactions','update'), '8a';
  assert not has_table_privilege('authenticated','public.transactions','delete'), '8b';
  assert has_table_privilege('authenticated','public.transactions','select'), '8c';
  assert not has_table_privilege('authenticated','public.operator_sessions','select'), '8d';
  assert not has_function_privilege('anon','public.operator_login(uuid, text)','execute'), '8e';

  -- 9. Como authenticated de verdad: increment_task (invoker) puede llamar al control.
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role','authenticated')::text, true);
  perform set_config('request.headers', '{}', true);
  set local role authenticated;
  perform public.increment_task(gen_random_uuid(), 1, v_op);
  reset role;

  raise exception 'CHECKS OK (rollback)';
end;
$$;

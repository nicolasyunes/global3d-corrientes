-- Pase de operador, etapa 2: exigirlo. NO aplicar hasta que el front que manda el
-- pase esté en producción. Al aplicarla, moverla a supabase/migrations/ con la
-- versión que asigne Supabase.

create or replace function public._require_session(p_operator uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  -- El servidor (service_role) y el editor SQL no usan pase.
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', '')
     <> 'authenticated' then
    return;
  end if;
  if not exists (select 1 from public.operator_sessions s
                 where s.token_hash = public._operator_token_hash()
                   and s.operator_id = p_operator
                   and s.user_id = auth.uid() and s.expires_at > now()) then
    raise exception 'Poné tu PIN de nuevo (sesión de operador vencida)';
  end if;
end;
$$;

-- Verificaba el PIN sin límite de intentos; la reemplaza operator_login.
revoke execute on function public.verify_operator_pin(uuid, text) from authenticated;

-- Sincronización para la app iOS (modo sin internet).
-- Aditiva y compatible con la web: si no se envían las claves nuevas
-- ("id" en un alta, "base_actualizado_en" en una edición), guardar_movimiento
-- se comporta exactamente como antes.
--
-- Para revertir: volver a ejecutar la definición de guardar_movimiento de
-- 20261214000001_esquema_base.sql (sección "Guardar un movimiento").

create or replace function public.guardar_movimiento(p jsonb, p_id uuid default null, p_reparto jsonb default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare t public.transactions; tid uuid; resto bigint; parte bigint; m record; s jsonb;
begin
  if p_id is null then
    -- Alta idempotente: un id generado en el dispositivo que ya existe
    -- significa que este envío ya se había guardado (reintento tras un corte).
    tid := nullif(p ->> 'id', '')::uuid;
    if tid is not null then
      select * into t from public.transactions where id = tid;
      if found then return t.id; end if;
    end if;
    insert into public.transactions (id, owner_user_id, household_id, tipo, monto, fecha, descripcion,
      account_id, to_account_id, category_id, naturaleza, metodo_pago, pagado_por, notas)
    values (
      coalesce(tid, gen_random_uuid()), nullif(p ->> 'owner_user_id', '')::uuid, nullif(p ->> 'household_id', '')::uuid,
      (p ->> 'tipo')::public.tipo_movimiento, (p ->> 'monto')::bigint, (p ->> 'fecha')::date,
      p ->> 'descripcion', (p ->> 'account_id')::uuid, nullif(p ->> 'to_account_id', '')::uuid,
      nullif(p ->> 'category_id', '')::uuid,
      coalesce(nullif(p ->> 'naturaleza', ''), 'variable')::public.naturaleza_movimiento,
      nullif(p ->> 'metodo_pago', '')::public.metodo_pago,
      coalesce(nullif(p ->> 'pagado_por', '')::uuid, auth.uid()), nullif(p ->> 'notas', ''))
    returning * into t;
  else
    -- Edición con la versión que vio el dispositivo: si la pareja la cambió
    -- después, no se pisa su cambio.
    if p ? 'base_actualizado_en' then
      select * into t from public.transactions where id = p_id for update;  -- espera a una edición en curso de la pareja
      if not found then raise exception 'CONFLICTO: el movimiento ya no existe'; end if;
      if t.actualizado_en > (p ->> 'base_actualizado_en')::timestamptz then
        raise exception 'CONFLICTO: el movimiento cambió desde que se editó';
      end if;
    end if;
    update public.transactions set
      monto = coalesce((p ->> 'monto')::bigint, monto),
      fecha = coalesce((p ->> 'fecha')::date, fecha),
      descripcion = coalesce(p ->> 'descripcion', descripcion),
      account_id = coalesce((p ->> 'account_id')::uuid, account_id),
      to_account_id = case when p ? 'to_account_id' then nullif(p ->> 'to_account_id', '')::uuid else to_account_id end,
      category_id = case when p ? 'category_id' then nullif(p ->> 'category_id', '')::uuid else category_id end,
      naturaleza = coalesce(nullif(p ->> 'naturaleza', '')::public.naturaleza_movimiento, naturaleza),
      metodo_pago = case when p ? 'metodo_pago' then nullif(p ->> 'metodo_pago', '')::public.metodo_pago else metodo_pago end,
      pagado_por = coalesce(nullif(p ->> 'pagado_por', '')::uuid, pagado_por),
      notas = case when p ? 'notas' then nullif(p ->> 'notas', '') else notas end
    where id = p_id
    returning * into t;
    if not found then raise exception 'Movimiento no encontrado'; end if;
    delete from public.transaction_splits where transaction_id = t.id;
  end if;

  if t.household_id is not null and t.tipo = 'gasto' then
    if p_reparto is not null and jsonb_array_length(p_reparto) > 0 then
      for s in select * from jsonb_array_elements(p_reparto) loop
        insert into public.transaction_splits (transaction_id, user_id, monto)
        values (t.id, (s ->> 'user_id')::uuid, (s ->> 'monto')::bigint);
      end loop;
    else
      resto := t.monto;
      for m in
        select user_id, porcentaje_aporte, row_number() over (order by user_id) as rn, count(*) over () as total
          from public.household_members where household_id = t.household_id
      loop
        if m.rn = m.total then parte := resto;
        else parte := round(t.monto * m.porcentaje_aporte / 100); end if;
        insert into public.transaction_splits (transaction_id, user_id, monto) values (t.id, m.user_id, parte);
        resto := resto - parte;
      end loop;
    end if;
  end if;
  return t.id;
end $$;
revoke all on function public.guardar_movimiento(jsonb, uuid, jsonb) from public, anon;
grant execute on function public.guardar_movimiento(jsonb, uuid, jsonb) to authenticated;

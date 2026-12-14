-- =====================================================================
-- Tarjetas de crédito (fase 3).
--
-- Una tarjeta es a la vez una cuenta (tipo 'tarjeta') y una deuda:
--  * Cada compra es un gasto normal desde la cuenta de la tarjeta, con su
--    categoría: cuenta en el mes en que se hace y sube la deuda.
--  * Pagar la tarjeta es un traspaso desde otra cuenta hacia la tarjeta:
--    baja la deuda y NO es un gasto (el gasto ya se contó con la compra).
--  * Los intereses que cobra el banco son un gasto (categoría Deudas)
--    desde la tarjeta: suben la deuda.
-- La deuda de la tarjeta es el saldo negativo de su cuenta, así nunca se
-- desalinea con los movimientos.
-- =====================================================================

alter table public.debts add column account_id uuid unique references public.accounts (id);
alter table public.debts add column cupo bigint check (cupo is null or cupo > 0);
alter table public.debts drop constraint debts_saldo_inicial_check;
alter table public.debts add constraint debts_saldo_inicial_check
  check (saldo_inicial > 0 or (account_id is not null and saldo_inicial >= 0));

-- La cuenta de una tarjeta debe ser tipo 'tarjeta' y del mismo ámbito.
create or replace function public.validar_deuda()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if new.owner_user_id is not null and new.responsable <> new.owner_user_id then
    raise exception 'En una deuda personal, el responsable es el dueño';
  end if;
  if new.household_id is not null and not exists (
    select 1 from public.household_members where household_id = new.household_id and user_id = new.responsable
  ) then
    raise exception 'El responsable debe ser miembro del espacio compartido';
  end if;
  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception 'No se puede cambiar la cuenta de una tarjeta';
  end if;
  if new.account_id is not null then
    select tipo, owner_user_id, household_id into a from public.accounts where id = new.account_id;
    if not found or a.tipo <> 'tarjeta' then
      raise exception 'La cuenta de la tarjeta debe ser de tipo tarjeta';
    end if;
    if a.owner_user_id is distinct from new.owner_user_id or a.household_id is distinct from new.household_id then
      raise exception 'La tarjeta y su cuenta deben ser del mismo espacio';
    end if;
  end if;
  return new;
end $$;

-- Archivar una tarjeta archiva también su cuenta.
create or replace function public.archivar_cuenta_tarjeta()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.account_id is not null and new.archivada and not old.archivada then
    update public.accounts set archivada = true where id = new.account_id;
  end if;
  return null;
end $$;
create trigger debts_archivar_cuenta after update of archivada on public.debts
  for each row execute function public.archivar_cuenta_tarjeta();

-- Estado de cada deuda. Para tarjetas, el saldo sale de su cuenta.
drop view public.v_deudas;
create view public.v_deudas with (security_invoker = true) as
  select d.*,
         (d.account_id is not null) as es_tarjeta,
         coalesce(p.capital, 0)::bigint as capital_pagado,
         coalesce(p.interes, 0)::bigint as intereses_pagados,
         (case when d.account_id is not null then greatest(-coalesce(s.saldo, 0), 0)
               else greatest(d.saldo_inicial - coalesce(p.capital, 0), 0) end)::bigint as saldo_pendiente,
         (case when d.account_id is not null and d.cupo is not null
               then greatest(d.cupo - greatest(-coalesce(s.saldo, 0), 0), 0) end)::bigint as cupo_disponible,
         p.ultimo as ultimo_pago,
         coalesce(p.numero, 0)::int as numero_pagos
    from public.debts d
    left join lateral (
      select sum(x.capital) as capital, sum(x.interes) as interes, max(x.fecha) as ultimo, count(*) as numero
        from public.debt_payments x where x.debt_id = d.id
    ) p on true
    left join public.v_saldos_cuenta s on s.account_id = d.account_id;

-- Los pagos de deudas normales no aplican a tarjetas.
create or replace function public.registrar_pago_deuda(
  p_deuda uuid, p_monto bigint, p_interes bigint, p_fecha date, p_cuenta uuid
) returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.v_deudas; tid uuid; cat uuid; pid uuid;
begin
  select * into d from public.v_deudas where id = p_deuda;
  if not found then raise exception 'Deuda no encontrada'; end if;
  if d.es_tarjeta then raise exception 'Para una tarjeta usa "Pagar tarjeta"'; end if;
  if d.archivada then raise exception 'La deuda está archivada'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El pago debe ser mayor que cero'; end if;
  if p_interes is null or p_interes < 0 or p_interes > p_monto then
    raise exception 'Los intereses deben estar entre cero y el valor del pago';
  end if;
  if p_monto - p_interes > d.saldo_pendiente then
    raise exception 'El abono a capital supera el saldo pendiente';
  end if;

  select id into cat from public.categories
   where nombre = 'Deudas' and tipo = 'gasto'
     and owner_user_id is not distinct from d.owner_user_id
     and household_id is not distinct from d.household_id;

  tid := public.guardar_movimiento(jsonb_strip_nulls(jsonb_build_object(
    'owner_user_id', d.owner_user_id, 'household_id', d.household_id,
    'tipo', 'gasto', 'monto', p_monto, 'fecha', p_fecha,
    'descripcion', 'Pago ' || d.nombre, 'account_id', p_cuenta,
    'category_id', cat, 'naturaleza', 'fijo', 'pagado_por', auth.uid())));

  insert into public.debt_payments (debt_id, transaction_id, fecha, capital, interes, pagado_por)
  values (d.id, tid, p_fecha, p_monto - p_interes, p_interes, auth.uid())
  returning id into pid;
  return pid;
end $$;

-- Crear una tarjeta: su cuenta (con la deuda actual como saldo negativo) y su deuda.
create or replace function public.crear_tarjeta(
  p_household uuid, p_nombre text, p_acreedor text, p_deuda_actual bigint, p_cupo bigint,
  p_tasa_ea numeric, p_cuota bigint, p_dia_pago smallint, p_responsable uuid, p_notas text
) returns uuid language plpgsql security invoker set search_path = public as $$
declare u uuid := auth.uid(); cta uuid; did uuid;
begin
  if u is null then raise exception 'No autenticado'; end if;
  if p_deuda_actual is null or p_deuda_actual < 0 then raise exception 'La deuda actual no es válida'; end if;
  if p_cupo is not null and p_deuda_actual > p_cupo then
    raise exception 'La deuda actual no puede superar el cupo';
  end if;
  insert into public.accounts (owner_user_id, household_id, nombre, tipo, saldo_inicial, creado_por)
  values (case when p_household is null then u end, p_household, 'Tarjeta ' || trim(p_nombre),
          'tarjeta', -p_deuda_actual, u)
  returning id into cta;
  insert into public.debts (owner_user_id, household_id, nombre, acreedor, saldo_inicial, cupo, tasa_ea,
                            cuota_mensual, dia_pago, responsable, notas, account_id)
  values (case when p_household is null then u end, p_household, trim(p_nombre), coalesce(p_acreedor, ''),
          p_deuda_actual, p_cupo, coalesce(p_tasa_ea, 0), coalesce(p_cuota, 0), p_dia_pago,
          case when p_household is null then u else coalesce(p_responsable, u) end, p_notas, cta)
  returning id into did;
  return did;
end $$;
revoke all on function public.crear_tarjeta(uuid, text, text, bigint, bigint, numeric, bigint, smallint, uuid, text) from public, anon;
grant execute on function public.crear_tarjeta(uuid, text, text, bigint, bigint, numeric, bigint, smallint, uuid, text) to authenticated;

-- Pagar la tarjeta: traspaso desde otra cuenta hacia la tarjeta (no es gasto).
create or replace function public.pagar_tarjeta(
  p_deuda uuid, p_monto bigint, p_fecha date, p_cuenta uuid
) returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.v_deudas; tid uuid; pid uuid;
begin
  select * into d from public.v_deudas where id = p_deuda;
  if not found then raise exception 'Tarjeta no encontrada'; end if;
  if not d.es_tarjeta then raise exception 'Esta deuda no es una tarjeta'; end if;
  if d.archivada then raise exception 'La tarjeta está archivada'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El pago debe ser mayor que cero'; end if;
  if p_monto > d.saldo_pendiente then raise exception 'El pago supera la deuda de la tarjeta'; end if;
  if p_cuenta = d.account_id then raise exception 'Elige la cuenta de donde sale el pago'; end if;

  tid := public.guardar_movimiento(jsonb_strip_nulls(jsonb_build_object(
    'owner_user_id', d.owner_user_id, 'household_id', d.household_id,
    'tipo', 'traspaso', 'monto', p_monto, 'fecha', p_fecha,
    'descripcion', 'Pago tarjeta ' || d.nombre, 'account_id', p_cuenta,
    'to_account_id', d.account_id, 'naturaleza', 'fijo', 'pagado_por', auth.uid())));

  insert into public.debt_payments (debt_id, transaction_id, fecha, capital, interes, pagado_por)
  values (d.id, tid, p_fecha, p_monto, 0, auth.uid())
  returning id into pid;
  return pid;
end $$;
revoke all on function public.pagar_tarjeta(uuid, bigint, date, uuid) from public, anon;
grant execute on function public.pagar_tarjeta(uuid, bigint, date, uuid) to authenticated;

-- Intereses o cuota de manejo cobrados por el banco: gasto desde la tarjeta.
create or replace function public.cargar_interes_tarjeta(
  p_deuda uuid, p_monto bigint, p_fecha date, p_concepto text default 'Intereses'
) returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.v_deudas; tid uuid; cat uuid; pid uuid;
begin
  select * into d from public.v_deudas where id = p_deuda;
  if not found then raise exception 'Tarjeta no encontrada'; end if;
  if not d.es_tarjeta then raise exception 'Esta deuda no es una tarjeta'; end if;
  if d.archivada then raise exception 'La tarjeta está archivada'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El valor debe ser mayor que cero'; end if;

  select id into cat from public.categories
   where nombre = 'Deudas' and tipo = 'gasto'
     and owner_user_id is not distinct from d.owner_user_id
     and household_id is not distinct from d.household_id;

  tid := public.guardar_movimiento(jsonb_strip_nulls(jsonb_build_object(
    'owner_user_id', d.owner_user_id, 'household_id', d.household_id,
    'tipo', 'gasto', 'monto', p_monto, 'fecha', p_fecha,
    'descripcion', coalesce(nullif(trim(p_concepto), ''), 'Intereses') || ' ' || d.nombre,
    'account_id', d.account_id, 'category_id', cat, 'naturaleza', 'fijo', 'pagado_por', auth.uid())));

  insert into public.debt_payments (debt_id, transaction_id, fecha, capital, interes, pagado_por)
  values (d.id, tid, p_fecha, 0, p_monto, auth.uid())
  returning id into pid;
  return pid;
end $$;
revoke all on function public.cargar_interes_tarjeta(uuid, bigint, date, text) from public, anon;
grant execute on function public.cargar_interes_tarjeta(uuid, bigint, date, text) to authenticated;

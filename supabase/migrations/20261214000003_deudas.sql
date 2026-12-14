-- =====================================================================
-- Deudas (fase 3): deudas personales o compartidas y su historial de pagos.
--
--  * Misma regla de ámbito que el resto: personal (owner_user_id) XOR
--    compartida (household_id), protegida con RLS.
--  * Cada pago es un gasto real (sale dinero de una cuenta) y además queda
--    en debt_payments con su parte de capital e intereses. Si se borra el
--    movimiento, el pago desaparece con él (on delete cascade), así el
--    saldo de la deuda nunca queda desalineado con el flujo de caja.
--  * Tasa de interés en efectivo anual (E.A.), como la reportan los bancos
--    en Colombia.
-- =====================================================================

create table public.debts (
  id               uuid primary key default gen_random_uuid(),
  owner_user_id    uuid references auth.users (id) on delete cascade,
  household_id     uuid references public.households (id) on delete cascade,
  nombre           text not null check (length(trim(nombre)) between 1 and 80),
  acreedor         text not null default '' check (length(acreedor) <= 80),
  -- Lo que se debía al registrarla (o el monto del crédito).
  saldo_inicial    bigint not null check (saldo_inicial > 0),
  tasa_ea          numeric(7,3) not null default 0 check (tasa_ea >= 0 and tasa_ea <= 500),
  cuota_mensual    bigint not null default 0 check (cuota_mensual >= 0),
  dia_pago         smallint check (dia_pago between 1 and 31),
  fecha_inicio     date not null default current_date,
  plazo_meses      int check (plazo_meses between 1 and 600),
  fecha_vencimiento date,
  responsable      uuid not null default auth.uid() references auth.users (id),
  notas            text check (length(notas) <= 300),
  archivada        boolean not null default false,
  creado_por       uuid not null default auth.uid() references auth.users (id),
  creado_en        timestamptz not null default now(),
  check (num_nonnulls(owner_user_id, household_id) = 1),
  check (fecha_vencimiento is null or fecha_vencimiento >= fecha_inicio)
);

create table public.debt_payments (
  id             uuid primary key default gen_random_uuid(),
  debt_id        uuid not null references public.debts (id) on delete cascade,
  transaction_id uuid not null unique references public.transactions (id) on delete cascade,
  fecha          date not null,
  capital        bigint not null check (capital >= 0),
  interes        bigint not null check (interes >= 0),
  pagado_por     uuid not null default auth.uid() references auth.users (id),
  creado_en      timestamptz not null default now(),
  check (capital + interes > 0)
);
create index debt_payments_debt on public.debt_payments (debt_id, fecha);

-- Responsable: el dueño (personal) o un miembro del hogar (compartida).
create or replace function public.validar_deuda()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_user_id is not null and new.responsable <> new.owner_user_id then
    raise exception 'En una deuda personal, el responsable es el dueño';
  end if;
  if new.household_id is not null and not exists (
    select 1 from public.household_members where household_id = new.household_id and user_id = new.responsable
  ) then
    raise exception 'El responsable debe ser miembro del espacio compartido';
  end if;
  return new;
end $$;
create trigger debts_validar before insert or update on public.debts
  for each row execute function public.validar_deuda();
create trigger debts_ambito before update on public.debts
  for each row execute function public.ambito_inmutable();
create trigger audit_debts after insert or update or delete on public.debts
  for each row execute function public.registrar_cambio();

alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;

create policy ambito_select on public.debts for select to authenticated
  using (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));
create policy ambito_insert on public.debts for insert to authenticated
  with check (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));
create policy ambito_update on public.debts for update to authenticated
  using (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)))
  with check (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));
create policy ambito_delete on public.debts for delete to authenticated
  using (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));

-- Los pagos siguen la visibilidad de su deuda. Se crean con registrar_pago_deuda.
create policy pagos_ver on public.debt_payments for select to authenticated
  using (exists (select 1 from public.debts d where d.id = debt_id));
create policy pagos_crear on public.debt_payments for insert to authenticated
  with check (
    exists (select 1 from public.debts d where d.id = debt_id)
    and exists (select 1 from public.transactions t where t.id = transaction_id)
  );

-- Estado de cada deuda (permisos de quien consulta).
create view public.v_deudas with (security_invoker = true) as
  select d.*,
         coalesce(sum(p.capital), 0)::bigint as capital_pagado,
         coalesce(sum(p.interes), 0)::bigint as intereses_pagados,
         greatest(d.saldo_inicial - coalesce(sum(p.capital), 0), 0)::bigint as saldo_pendiente,
         max(p.fecha) as ultimo_pago,
         count(p.id)::int as numero_pagos
    from public.debts d
    left join public.debt_payments p on p.debt_id = d.id
   group by d.id;

-- Categoría "Deudas" para los pagos.
create or replace function public.sembrar_categorias(p_owner uuid, p_household uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.categories (owner_user_id, household_id, nombre, tipo, esencial)
  select p_owner, p_household, c.nombre, c.tipo::public.tipo_categoria, c.esencial
  from (values
    ('Salario', 'ingreso', false), ('Trabajo independiente', 'ingreso', false),
    ('Negocios', 'ingreso', false), ('Comisiones', 'ingreso', false),
    ('Ingresos adicionales', 'ingreso', false), ('Otros ingresos', 'ingreso', false),
    ('Vivienda', 'gasto', true), ('Alimentación', 'gasto', true),
    ('Transporte', 'gasto', true), ('Servicios', 'gasto', true),
    ('Salud', 'gasto', true), ('Entretenimiento', 'gasto', false),
    ('Compras personales', 'gasto', false), ('Educación', 'gasto', false),
    ('Suscripciones', 'gasto', false), ('Mascotas', 'gasto', true),
    ('Deudas', 'gasto', true), ('Otros gastos', 'gasto', false)
  ) as c(nombre, tipo, esencial)
  on conflict do nothing;
end $$;
revoke all on function public.sembrar_categorias(uuid, uuid) from public, anon, authenticated;

insert into public.categories (owner_user_id, nombre, tipo, esencial)
  select id, 'Deudas', 'gasto', true from public.profiles
  on conflict do nothing;
insert into public.categories (household_id, nombre, tipo, esencial)
  select id, 'Deudas', 'gasto', true from public.households
  on conflict do nothing;

-- Registrar un pago: gasto + detalle de capital e intereses, en una sola transacción.
create or replace function public.registrar_pago_deuda(
  p_deuda uuid, p_monto bigint, p_interes bigint, p_fecha date, p_cuenta uuid
) returns uuid language plpgsql security invoker set search_path = public as $$
declare d public.v_deudas; tid uuid; cat uuid; pid uuid;
begin
  select * into d from public.v_deudas where id = p_deuda;
  if not found then raise exception 'Deuda no encontrada'; end if;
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
revoke all on function public.registrar_pago_deuda(uuid, bigint, bigint, date, uuid) from public, anon;
grant execute on function public.registrar_pago_deuda(uuid, bigint, bigint, date, uuid) to authenticated;

-- =====================================================================
-- Independencia Financiera: esquema base (fase 2, MVP)
--
-- Reglas que garantiza este archivo:
--  * Dinero en BIGINT (centavos de la moneda). Nunca float.
--  * Cada fila financiera es personal (owner_user_id) o compartida
--    (household_id), nunca ambas ni ninguna.
--  * La privacidad se aplica con Row Level Security en Postgres: un
--    usuario no puede leer ni modificar filas personales del otro aunque
--    llame directo a la API.
--  * Los traspasos no cuentan como ingreso ni gasto.
--  * Historial de cambios por triggers.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.tipo_movimiento as enum ('ingreso', 'gasto', 'traspaso');
create type public.naturaleza_movimiento as enum ('fijo', 'variable', 'extraordinario');
create type public.tipo_cuenta as enum ('efectivo', 'banco', 'ahorro', 'tarjeta', 'meta', 'otra');
create type public.tipo_categoria as enum ('ingreso', 'gasto');
create type public.frecuencia as enum ('semanal', 'quincenal', 'mensual', 'bimestral', 'trimestral', 'anual');
create type public.metodo_pago as enum ('efectivo', 'debito', 'credito', 'transferencia', 'otro');
create type public.tipo_item_plan as enum ('inicial', 'mensual');

-- ---------------------------------------------------------------------
-- Perfiles
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  nombre        text not null default '',
  moneda        char(3) not null default 'COP',
  zona_horaria  text not null default 'America/Bogota',
  creado_en     timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Espacio compartido (hogar) y miembros
-- ---------------------------------------------------------------------
create table public.households (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (length(trim(nombre)) between 1 and 80),
  moneda     char(3) not null default 'COP',
  creado_por uuid not null references auth.users (id),
  creado_en  timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  rol          text not null default 'miembro' check (rol in ('creador', 'miembro')),
  -- Porcentaje por defecto que asume esta persona en gastos compartidos.
  porcentaje_aporte numeric(5,2) not null default 50 check (porcentaje_aporte between 0 and 100),
  unido_en     timestamptz not null default now(),
  primary key (household_id, user_id)
);
-- Una persona pertenece como máximo a un hogar.
create unique index household_members_un_hogar_por_usuario on public.household_members (user_id);

create table public.invitations (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email        text not null,
  token_hash   text not null unique,
  creada_por   uuid not null references auth.users (id),
  expira_en    timestamptz not null default now() + interval '72 hours',
  aceptada_en  timestamptz,
  aceptada_por uuid references auth.users (id),
  creada_en    timestamptz not null default now()
);

-- ¿El usuario actual es miembro del hogar? security definer para que las
-- políticas no se llamen a sí mismas recursivamente.
create or replace function public.es_miembro(h uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = h and m.user_id = auth.uid()
  );
$$;

create or replace function public.mi_hogar()
returns uuid
language sql stable security definer set search_path = public
as $$
  select household_id from public.household_members where user_id = auth.uid();
$$;

-- Máximo dos miembros por hogar.
create or replace function public.limitar_miembros()
returns trigger language plpgsql as $$
begin
  if (select count(*) from public.household_members where household_id = new.household_id) >= 2 then
    raise exception 'El espacio compartido ya tiene dos miembros';
  end if;
  return new;
end $$;
create trigger household_members_max_dos before insert on public.household_members
  for each row execute function public.limitar_miembros();

-- ---------------------------------------------------------------------
-- Patrón de propiedad: personal XOR compartido
-- ---------------------------------------------------------------------
-- Cuentas
create table public.accounts (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users (id) on delete cascade,
  household_id  uuid references public.households (id) on delete cascade,
  nombre        text not null check (length(trim(nombre)) between 1 and 80),
  tipo          public.tipo_cuenta not null default 'banco',
  saldo_inicial bigint not null default 0,
  moneda        char(3) not null default 'COP',
  archivada     boolean not null default false,
  creado_por    uuid not null default auth.uid() references auth.users (id),
  creado_en     timestamptz not null default now(),
  check (num_nonnulls(owner_user_id, household_id) = 1)
);

-- Categorías
create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users (id) on delete cascade,
  household_id  uuid references public.households (id) on delete cascade,
  nombre        text not null check (length(trim(nombre)) between 1 and 60),
  tipo          public.tipo_categoria not null,
  esencial      boolean not null default false,
  icono         text,
  archivada     boolean not null default false,
  creado_en     timestamptz not null default now(),
  check (num_nonnulls(owner_user_id, household_id) = 1)
);
create unique index categories_nombre_unico on public.categories
  (coalesce(owner_user_id, household_id), tipo, lower(nombre));

-- Reglas recurrentes (ingresos y gastos que se repiten)
create table public.recurring_rules (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users (id) on delete cascade,
  household_id  uuid references public.households (id) on delete cascade,
  tipo          public.tipo_movimiento not null check (tipo in ('ingreso', 'gasto')),
  descripcion   text not null,
  monto         bigint not null check (monto > 0),
  account_id    uuid not null references public.accounts (id) on delete cascade,
  category_id   uuid references public.categories (id) on delete set null,
  naturaleza    public.naturaleza_movimiento not null default 'fijo',
  metodo_pago   public.metodo_pago,
  pagado_por    uuid references auth.users (id),
  frecuencia    public.frecuencia not null,
  fecha_inicio  date not null,
  fecha_fin     date,
  activa        boolean not null default true,
  creado_por    uuid not null default auth.uid() references auth.users (id),
  creado_en     timestamptz not null default now(),
  check (num_nonnulls(owner_user_id, household_id) = 1),
  check (fecha_fin is null or fecha_fin >= fecha_inicio)
);

-- Movimientos
create table public.transactions (
  id              uuid primary key default gen_random_uuid(),
  owner_user_id   uuid references auth.users (id) on delete cascade,
  household_id    uuid references public.households (id) on delete cascade,
  tipo            public.tipo_movimiento not null,
  monto           bigint not null check (monto > 0),
  fecha           date not null,
  descripcion     text not null check (length(trim(descripcion)) between 1 and 200),
  -- ingreso: cuenta destino. gasto: cuenta origen. traspaso: origen.
  account_id      uuid not null references public.accounts (id),
  -- solo traspasos: cuenta destino.
  to_account_id   uuid references public.accounts (id),
  category_id     uuid references public.categories (id) on delete set null,
  naturaleza      public.naturaleza_movimiento not null default 'variable',
  metodo_pago     public.metodo_pago,
  -- quién puso el dinero (en compartidos) o quién aporta (en traspasos a metas)
  pagado_por      uuid not null default auth.uid() references auth.users (id),
  notas           text,
  recurring_rule_id uuid references public.recurring_rules (id) on delete set null,
  fecha_ocurrencia date,
  creado_por      uuid not null default auth.uid() references auth.users (id),
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  check (num_nonnulls(owner_user_id, household_id) = 1),
  check ((tipo = 'traspaso') = (to_account_id is not null)),
  check (to_account_id is null or to_account_id <> account_id),
  check (tipo <> 'traspaso' or category_id is null)
);
-- Un recurrente genera como máximo un movimiento por periodo.
create unique index transactions_recurrente_unico
  on public.transactions (recurring_rule_id, fecha_ocurrencia)
  where recurring_rule_id is not null;
create index transactions_owner_fecha on public.transactions (owner_user_id, fecha);
create index transactions_household_fecha on public.transactions (household_id, fecha);
create index transactions_account on public.transactions (account_id);
create index transactions_to_account on public.transactions (to_account_id);

-- Reparto de gastos compartidos entre las dos personas
create table public.transaction_splits (
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  user_id        uuid not null references auth.users (id),
  monto          bigint not null check (monto >= 0),
  primary key (transaction_id, user_id)
);

-- Metas de ahorro (el dinero vive en una cuenta de tipo 'meta')
create table public.goals (
  id            uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users (id) on delete cascade,
  household_id  uuid references public.households (id) on delete cascade,
  nombre        text not null check (length(trim(nombre)) between 1 and 80),
  descripcion   text,
  monto_objetivo bigint not null check (monto_objetivo > 0),
  fecha_inicio  date not null default current_date,
  fecha_limite  date,
  account_id    uuid not null unique references public.accounts (id),
  es_independencia boolean not null default false,
  archivada     boolean not null default false,
  creado_por    uuid not null default auth.uid() references auth.users (id),
  creado_en     timestamptz not null default now(),
  check (num_nonnulls(owner_user_id, household_id) = 1),
  check (fecha_limite is null or fecha_limite >= fecha_inicio)
);

-- Aporte pactado de cada persona a una meta compartida (porcentaje)
create table public.goal_members (
  goal_id    uuid not null references public.goals (id) on delete cascade,
  user_id    uuid not null references auth.users (id),
  porcentaje numeric(5,2) not null check (porcentaje between 0 and 100),
  primary key (goal_id, user_id)
);

-- Plan de independencia
create table public.independence_plans (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null unique references public.households (id) on delete cascade,
  meses_fondo_emergencia numeric(4,1) not null default 4 check (meses_fondo_emergencia between 0 and 24),
  fecha_objetivo date,
  goal_id        uuid references public.goals (id) on delete set null,
  -- Ingresos mensuales estimados por persona {user_id: centavos} y otros supuestos
  supuestos      jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now()
);

create table public.plan_items (
  id         uuid primary key default gen_random_uuid(),
  plan_id    uuid not null references public.independence_plans (id) on delete cascade,
  tipo       public.tipo_item_plan not null,
  concepto   text not null check (length(trim(concepto)) between 1 and 80),
  monto      bigint not null check (monto >= 0),
  esencial   boolean not null default true,
  orden      int not null default 0
);

-- Información personal que cada uno decide compartir (solo lectura)
create table public.sharing_grants (
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  household_id  uuid not null references public.households (id) on delete cascade,
  tipo          text not null check (tipo in ('resumen_mensual', 'saldo_total', 'metas_personales')),
  creado_en     timestamptz not null default now(),
  primary key (owner_user_id, household_id, tipo)
);

-- Historial de cambios
create table public.audit_log (
  id            bigint generated always as identity primary key,
  tabla         text not null,
  registro_id   uuid,
  accion        text not null,
  antes         jsonb,
  despues       jsonb,
  owner_user_id uuid,
  household_id  uuid,
  actor         uuid default auth.uid(),
  en            timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Integridad entre cuentas y ámbitos
-- ---------------------------------------------------------------------
-- Verifica que la cuenta pertenezca al mismo ámbito que la fila, o, en un
-- traspaso, que sea una cuenta personal de quien aporta y que esa persona
-- sea miembro del hogar.
create or replace function public.validar_cuenta(
  p_account uuid, p_owner uuid, p_household uuid, p_persona uuid
) returns void
language plpgsql stable security definer set search_path = public
as $$
declare a record;
begin
  select owner_user_id, household_id into a from public.accounts where id = p_account;
  if not found then raise exception 'Cuenta inexistente'; end if;
  if p_owner is not null then
    if a.owner_user_id is distinct from p_owner then
      raise exception 'La cuenta no pertenece a este espacio personal';
    end if;
  else
    if a.household_id = p_household then return; end if;
    if a.owner_user_id = p_persona and exists (
      select 1 from public.household_members where household_id = p_household and user_id = p_persona
    ) then return; end if;
    raise exception 'La cuenta no pertenece a este espacio compartido';
  end if;
end $$;

create or replace function public.validar_movimiento()
returns trigger language plpgsql security definer set search_path = public as $$
declare cat record;
begin
  if new.owner_user_id is not null and new.pagado_por <> new.owner_user_id then
    raise exception 'En un movimiento personal, quien paga es el dueño';
  end if;
  if new.household_id is not null and not exists (
    select 1 from public.household_members where household_id = new.household_id and user_id = new.pagado_por
  ) then
    raise exception 'Quien paga debe ser miembro del espacio compartido';
  end if;

  -- En compartidos, solo los traspasos pueden tocar una cuenta personal,
  -- y solo la de quien aporta (pagado_por).
  if new.tipo = 'traspaso' then
    perform public.validar_cuenta(new.account_id, new.owner_user_id, new.household_id, new.pagado_por);
    perform public.validar_cuenta(new.to_account_id, new.owner_user_id, new.household_id, new.pagado_por);
    if new.household_id is not null and
       (select owner_user_id from public.accounts where id = new.account_id) is not null and
       (select owner_user_id from public.accounts where id = new.to_account_id) is not null then
      raise exception 'Un traspaso compartido debe tocar al menos una cuenta compartida';
    end if;
  else
    perform public.validar_cuenta(new.account_id, new.owner_user_id, new.household_id, null);
  end if;

  if new.category_id is not null then
    select * into cat from public.categories where id = new.category_id;
    if cat.owner_user_id is distinct from new.owner_user_id or cat.household_id is distinct from new.household_id then
      raise exception 'La categoría no pertenece a este espacio';
    end if;
    if cat.tipo::text <> new.tipo::text then
      raise exception 'La categoría no corresponde al tipo de movimiento';
    end if;
  end if;

  new.actualizado_en := now();
  return new;
end $$;
create trigger transactions_validar before insert or update on public.transactions
  for each row execute function public.validar_movimiento();

create or replace function public.validar_regla()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.validar_cuenta(new.account_id, new.owner_user_id, new.household_id, null);
  return new;
end $$;
create trigger recurring_rules_validar before insert or update on public.recurring_rules
  for each row execute function public.validar_regla();

create or replace function public.validar_meta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.validar_cuenta(new.account_id, new.owner_user_id, new.household_id, null);
  return new;
end $$;
create trigger goals_validar before insert or update on public.goals
  for each row execute function public.validar_meta();

-- No se puede pasar una fila de un dueño/hogar a otro.
create or replace function public.ambito_inmutable()
returns trigger language plpgsql as $$
begin
  if new.owner_user_id is distinct from old.owner_user_id
     or new.household_id is distinct from old.household_id then
    raise exception 'No se puede cambiar el ámbito (personal/compartido) de un registro';
  end if;
  return new;
end $$;
create trigger accounts_ambito before update on public.accounts for each row execute function public.ambito_inmutable();
create trigger categories_ambito before update on public.categories for each row execute function public.ambito_inmutable();
create trigger transactions_ambito before update on public.transactions for each row execute function public.ambito_inmutable();
create trigger recurring_rules_ambito before update on public.recurring_rules for each row execute function public.ambito_inmutable();
create trigger goals_ambito before update on public.goals for each row execute function public.ambito_inmutable();

-- El reparto de un gasto compartido debe sumar exactamente el monto.
create or replace function public.verificar_reparto()
returns trigger language plpgsql security definer set search_path = public as $$
declare t uuid; total bigint; monto_mov bigint; hh uuid; tp public.tipo_movimiento;
begin
  t := coalesce(new.transaction_id, old.transaction_id);
  select monto, household_id, tipo into monto_mov, hh, tp from public.transactions where id = t;
  if not found then return null; end if; -- movimiento borrado
  if hh is null or tp <> 'gasto' then
    if exists (select 1 from public.transaction_splits where transaction_id = t) then
      raise exception 'Solo los gastos compartidos se reparten';
    end if;
    return null;
  end if;
  select coalesce(sum(monto), 0) into total from public.transaction_splits where transaction_id = t;
  if total <> monto_mov then
    raise exception 'El reparto (%) no suma el monto del gasto (%)', total, monto_mov;
  end if;
  if exists (
    select 1 from public.transaction_splits s
    where s.transaction_id = t
      and not exists (select 1 from public.household_members m where m.household_id = hh and m.user_id = s.user_id)
  ) then
    raise exception 'El reparto incluye a alguien que no es miembro';
  end if;
  return null;
end $$;
create constraint trigger transaction_splits_suma
  after insert or update or delete on public.transaction_splits
  deferrable initially deferred
  for each row execute function public.verificar_reparto();

create or replace function public.verificar_reparto_mov()
returns trigger language plpgsql security definer set search_path = public as $$
declare total bigint;
begin
  if new.household_id is null or new.tipo <> 'gasto' then return null; end if;
  select coalesce(sum(monto), 0) into total from public.transaction_splits where transaction_id = new.id;
  if total <> new.monto then
    raise exception 'El reparto (%) no suma el monto del gasto (%)', total, new.monto;
  end if;
  return null;
end $$;
create constraint trigger transactions_reparto
  after insert or update on public.transactions
  deferrable initially deferred
  for each row execute function public.verificar_reparto_mov();

-- ---------------------------------------------------------------------
-- Historial de cambios (audit_log)
-- ---------------------------------------------------------------------
create or replace function public.registrar_cambio()
returns trigger language plpgsql security definer set search_path = public as $$
declare fila jsonb; o uuid; h uuid;
begin
  fila := to_jsonb(coalesce(new, old));
  o := nullif(fila ->> 'owner_user_id', '')::uuid;
  h := nullif(fila ->> 'household_id', '')::uuid;
  insert into public.audit_log (tabla, registro_id, accion, antes, despues, owner_user_id, household_id)
  values (
    tg_table_name,
    (fila ->> 'id')::uuid,
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
    o, h
  );
  return null;
end $$;

create trigger audit_accounts after insert or update or delete on public.accounts for each row execute function public.registrar_cambio();
create trigger audit_categories after insert or update or delete on public.categories for each row execute function public.registrar_cambio();
create trigger audit_transactions after insert or update or delete on public.transactions for each row execute function public.registrar_cambio();
create trigger audit_recurring after insert or update or delete on public.recurring_rules for each row execute function public.registrar_cambio();
create trigger audit_goals after insert or update or delete on public.goals for each row execute function public.registrar_cambio();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.households         enable row level security;
alter table public.household_members  enable row level security;
alter table public.invitations        enable row level security;
alter table public.accounts           enable row level security;
alter table public.categories         enable row level security;
alter table public.recurring_rules    enable row level security;
alter table public.transactions       enable row level security;
alter table public.transaction_splits enable row level security;
alter table public.goals              enable row level security;
alter table public.goal_members       enable row level security;
alter table public.independence_plans enable row level security;
alter table public.plan_items         enable row level security;
alter table public.sharing_grants     enable row level security;
alter table public.audit_log          enable row level security;

-- Perfiles: cada uno el suyo; el nombre del compañero de hogar es visible.
create policy perfil_propio on public.profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy perfil_companero on public.profiles for select to authenticated
  using (exists (
    select 1 from public.household_members m
    where m.user_id = profiles.id and m.household_id = public.mi_hogar()
  ));

-- Hogar: lo ven sus miembros. Se crea solo con la función crear_hogar.
create policy hogar_miembros on public.households for select to authenticated
  using (public.es_miembro(id));
create policy hogar_editar on public.households for update to authenticated
  using (public.es_miembro(id)) with check (public.es_miembro(id));

create policy miembros_ver on public.household_members for select to authenticated
  using (public.es_miembro(household_id));
create policy miembros_editar_propio on public.household_members for update to authenticated
  using (public.es_miembro(household_id)) with check (public.es_miembro(household_id));

create policy invitaciones_ver on public.invitations for select to authenticated
  using (public.es_miembro(household_id));

-- Patrón general: personal del dueño, o compartido de los miembros.
do $$
declare t text;
begin
  foreach t in array array['accounts', 'categories', 'recurring_rules', 'transactions', 'goals'] loop
    execute format($f$
      create policy ambito_select on public.%1$I for select to authenticated
        using (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));
      create policy ambito_insert on public.%1$I for insert to authenticated
        with check (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));
      create policy ambito_update on public.%1$I for update to authenticated
        using (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)))
        with check (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));
      create policy ambito_delete on public.%1$I for delete to authenticated
        using (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));
    $f$, t);
  end loop;
end $$;

create policy reparto_todo on public.transaction_splits for all to authenticated
  using (exists (select 1 from public.transactions t where t.id = transaction_id))
  with check (exists (select 1 from public.transactions t where t.id = transaction_id));

create policy meta_miembros_todo on public.goal_members for all to authenticated
  using (exists (select 1 from public.goals g where g.id = goal_id))
  with check (exists (select 1 from public.goals g where g.id = goal_id and g.household_id is not null));

create policy plan_miembros on public.independence_plans for all to authenticated
  using (public.es_miembro(household_id)) with check (public.es_miembro(household_id));
create policy plan_items_miembros on public.plan_items for all to authenticated
  using (exists (select 1 from public.independence_plans p where p.id = plan_id))
  with check (exists (select 1 from public.independence_plans p where p.id = plan_id));

create policy permisos_propios on public.sharing_grants for all to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid() and public.es_miembro(household_id));
create policy permisos_ver on public.sharing_grants for select to authenticated
  using (public.es_miembro(household_id));

create policy historial_ver on public.audit_log for select to authenticated
  using (owner_user_id = auth.uid() or (household_id is not null and public.es_miembro(household_id)));

-- ---------------------------------------------------------------------
-- Saldos (vistas con los permisos de quien consulta)
-- ---------------------------------------------------------------------
-- Efecto de cada movimiento sobre cada cuenta.
create view public.v_movimientos_cuenta with (security_invoker = true) as
  select t.account_id as account_id, t.id as transaction_id, t.fecha,
         case t.tipo when 'ingreso' then t.monto else -t.monto end as efecto
    from public.transactions t
  union all
  select t.to_account_id, t.id, t.fecha, t.monto
    from public.transactions t
   where t.tipo = 'traspaso';

create view public.v_saldos_cuenta with (security_invoker = true) as
  select a.id as account_id, a.owner_user_id, a.household_id, a.nombre, a.tipo, a.archivada,
         a.saldo_inicial + coalesce(sum(m.efecto), 0) as saldo
    from public.accounts a
    left join public.v_movimientos_cuenta m on m.account_id = a.id
   group by a.id;

-- Progreso de metas: acumulado = saldo de su cuenta.
create view public.v_metas with (security_invoker = true) as
  select g.*, s.saldo as acumulado,
         greatest(g.monto_objetivo - s.saldo, 0) as pendiente
    from public.goals g
    join public.v_saldos_cuenta s on s.account_id = g.account_id;

-- Aportes a cada meta por persona (traspasos hacia la cuenta de la meta).
create view public.v_aportes_meta with (security_invoker = true) as
  select g.id as goal_id, t.pagado_por as user_id,
         sum(case when t.to_account_id = g.account_id then t.monto else -t.monto end) as aportado,
         count(*) as numero
    from public.goals g
    join public.transactions t
      on t.tipo = 'traspaso' and (t.to_account_id = g.account_id or t.account_id = g.account_id)
   group by g.id, t.pagado_por;

-- ---------------------------------------------------------------------
-- Funciones de negocio
-- ---------------------------------------------------------------------
-- Categorías sugeridas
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
    ('Otros gastos', 'gasto', false)
  ) as c(nombre, tipo, esencial)
  on conflict do nothing;
end $$;

-- Al registrarse: perfil, categorías y una cuenta personal.
create or replace function public.nuevo_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nombre)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nombre', split_part(new.email, '@', 1)));
  perform public.sembrar_categorias(new.id, null);
  insert into public.accounts (owner_user_id, nombre, tipo, creado_por)
  values (new.id, 'Efectivo', 'efectivo', new.id);
  return new;
end $$;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.nuevo_usuario();

-- Crear el espacio compartido
create or replace function public.crear_hogar(p_nombre text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid; u uuid := auth.uid();
begin
  if u is null then raise exception 'No autenticado'; end if;
  if exists (select 1 from public.household_members where user_id = u) then
    raise exception 'Ya perteneces a un espacio compartido';
  end if;
  insert into public.households (nombre, creado_por) values (p_nombre, u) returning id into h;
  insert into public.household_members (household_id, user_id, rol) values (h, u, 'creador');
  perform public.sembrar_categorias(null, h);
  insert into public.accounts (household_id, nombre, tipo, creado_por)
  values (h, 'Fondo común', 'banco', u);
  insert into public.independence_plans (household_id) values (h);
  return h;
end $$;

-- Invitar al segundo usuario. Devuelve el token en claro una sola vez;
-- en la base solo queda su hash.
create or replace function public.crear_invitacion(p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare h uuid := public.mi_hogar(); tok text;
begin
  if h is null then raise exception 'Primero crea el espacio compartido'; end if;
  if (select count(*) from public.household_members where household_id = h) >= 2 then
    raise exception 'El espacio compartido ya tiene dos miembros';
  end if;
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  update public.invitations set expira_en = now()
   where household_id = h and aceptada_en is null and expira_en > now();
  insert into public.invitations (household_id, email, token_hash, creada_por)
  values (h, lower(trim(p_email)), encode(extensions.digest(tok, 'sha256'), 'hex'), auth.uid());
  return tok;
end $$;

create or replace function public.aceptar_invitacion(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv record; u uuid := auth.uid(); correo text;
begin
  if u is null then raise exception 'No autenticado'; end if;
  select * into inv from public.invitations
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;
  if not found or inv.aceptada_en is not null or inv.expira_en < now() then
    raise exception 'Invitación inválida o vencida';
  end if;
  select lower(email) into correo from auth.users where id = u;
  if correo is distinct from inv.email then
    raise exception 'La invitación es para otro correo';
  end if;
  insert into public.household_members (household_id, user_id, rol) values (inv.household_id, u, 'miembro');
  update public.invitations set aceptada_en = now(), aceptada_por = u where id = inv.id;
  return inv.household_id;
end $$;

-- Genera los movimientos recurrentes pendientes hasta p_hasta, sin duplicar.
-- Fecha de la ocurrencia número k (0, 1, 2…) de una regla. Se calcula
-- siempre desde la fecha de inicio para que el 31 no "derive" al 30.
create or replace function public.fecha_ocurrencia(inicio date, freq public.frecuencia, k int)
returns date language sql immutable as $$
  select (inicio + case freq
    when 'semanal' then make_interval(days => 7 * k)
    when 'quincenal' then make_interval(days => 14 * k)
    when 'mensual' then make_interval(months => k)
    when 'bimestral' then make_interval(months => 2 * k)
    when 'trimestral' then make_interval(months => 3 * k)
    when 'anual' then make_interval(years => k)
  end)::date;
$$;

create or replace function public.generar_recurrentes(p_hasta date default current_date)
returns int language plpgsql security invoker set search_path = public as $$
declare r record; f date; k int; n int := 0; tid uuid; pct record; resto bigint; parte bigint;
begin
  for r in select * from public.recurring_rules where activa loop
    k := 0;
    f := r.fecha_inicio;
    while f <= least(p_hasta, coalesce(r.fecha_fin, p_hasta)) loop
      insert into public.transactions (owner_user_id, household_id, tipo, monto, fecha, descripcion,
        account_id, category_id, naturaleza, metodo_pago, pagado_por, recurring_rule_id, fecha_ocurrencia)
      values (r.owner_user_id, r.household_id, r.tipo, r.monto, f, r.descripcion,
        r.account_id, r.category_id, r.naturaleza, r.metodo_pago,
        coalesce(r.pagado_por, r.owner_user_id, r.creado_por), r.id, f)
      on conflict (recurring_rule_id, fecha_ocurrencia) where recurring_rule_id is not null do nothing
      returning id into tid;
      if tid is not null then
        n := n + 1;
        if r.household_id is not null and r.tipo = 'gasto' then
          resto := r.monto;
          for pct in
            select user_id, porcentaje_aporte, row_number() over (order by user_id) as rn, count(*) over () as total
              from public.household_members where household_id = r.household_id
          loop
            if pct.rn = pct.total then parte := resto;
            else parte := round(r.monto * pct.porcentaje_aporte / 100); end if;
            insert into public.transaction_splits (transaction_id, user_id, monto) values (tid, pct.user_id, parte);
            resto := resto - parte;
          end loop;
        end if;
        tid := null;
      end if;
      k := k + 1;
      f := public.fecha_ocurrencia(r.fecha_inicio, r.frecuencia, k);
    end loop;
  end loop;
  return n;
end $$;

-- Permisos de ejecución
revoke all on function public.crear_hogar(text) from public, anon;
revoke all on function public.crear_invitacion(text) from public, anon;
revoke all on function public.aceptar_invitacion(text) from public, anon;
revoke all on function public.generar_recurrentes(date) from public, anon;
revoke all on function public.sembrar_categorias(uuid, uuid) from public, anon, authenticated;
revoke all on function public.validar_cuenta(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.crear_hogar(text) to authenticated;
grant execute on function public.crear_invitacion(text) to authenticated;
grant execute on function public.aceptar_invitacion(text) to authenticated;
grant execute on function public.generar_recurrentes(date) to authenticated;

-- ---------------------------------------------------------------------
-- Solo el dueño de una cuenta personal mueve su dinero, aunque el
-- traspaso sea compartido (aporte a una meta o al fondo común).
-- ---------------------------------------------------------------------
create or replace function public.proteger_cuentas_personales()
returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); fila record;
begin
  if u is null then  -- procesos internos sin usuario (p. ej. clave de servicio)
    return coalesce(new, old);
  end if;
  for fila in
    select a.owner_user_id from public.accounts a
     where a.owner_user_id is not null
       and a.id in (
         case when tg_op <> 'INSERT' then old.account_id end,
         case when tg_op <> 'INSERT' then old.to_account_id end,
         case when tg_op <> 'DELETE' then new.account_id end,
         case when tg_op <> 'DELETE' then new.to_account_id end)
  loop
    if fila.owner_user_id <> u then
      raise exception 'Solo el dueño de una cuenta personal puede mover su dinero';
    end if;
  end loop;
  return coalesce(new, old);
end $$;
create trigger transactions_cuentas_personales
  before insert or update or delete on public.transactions
  for each row execute function public.proteger_cuentas_personales();

-- ---------------------------------------------------------------------
-- Guardar un movimiento (y su reparto) en una sola transacción.
-- p: campos del movimiento. p_reparto: [{user_id, monto}] opcional; si es
-- un gasto compartido sin reparto, se usa el porcentaje de cada miembro.
-- ---------------------------------------------------------------------
create or replace function public.guardar_movimiento(p jsonb, p_id uuid default null, p_reparto jsonb default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare t public.transactions; tid uuid; resto bigint; parte bigint; m record; s jsonb;
begin
  if p_id is null then
    insert into public.transactions (owner_user_id, household_id, tipo, monto, fecha, descripcion,
      account_id, to_account_id, category_id, naturaleza, metodo_pago, pagado_por, notas)
    values (
      nullif(p ->> 'owner_user_id', '')::uuid, nullif(p ->> 'household_id', '')::uuid,
      (p ->> 'tipo')::public.tipo_movimiento, (p ->> 'monto')::bigint, (p ->> 'fecha')::date,
      p ->> 'descripcion', (p ->> 'account_id')::uuid, nullif(p ->> 'to_account_id', '')::uuid,
      nullif(p ->> 'category_id', '')::uuid,
      coalesce(nullif(p ->> 'naturaleza', ''), 'variable')::public.naturaleza_movimiento,
      nullif(p ->> 'metodo_pago', '')::public.metodo_pago,
      coalesce(nullif(p ->> 'pagado_por', '')::uuid, auth.uid()), nullif(p ->> 'notas', ''))
    returning * into t;
  else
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

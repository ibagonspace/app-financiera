-- Presupuesto total del hogar (vista Compartido del inicio).
-- Suma el disponible y el balance del mes de cada miembro SIN exponer sus
-- cuentas ni movimientos personales: solo devuelve totales por persona, y
-- solo de quien decidió compartirlos (tabla sharing_grants, tipos
-- 'saldo_total' y 'resumen_mensual', que ya existían en el esquema base).
-- Uno mismo siempre ve sus propios totales. comparte_* dice si esa persona
-- se los deja ver a su pareja.
--
-- Aditiva: no cambia tablas ni políticas. Para revertir:
--   drop function public.resumen_hogar(date, date);

create or replace function public.resumen_hogar(p_desde date, p_hasta date)
returns table (
  user_id uuid,
  nombre text,
  comparte_saldo boolean,
  comparte_resumen boolean,
  disponible bigint,
  ingresos bigint,
  gastos bigint
)
language sql stable security definer set search_path = public
as $$
  with h as (select public.mi_hogar() as id),
  miembros as (
    select m.user_id, coalesce(nullif(trim(p.nombre), ''), 'Sin nombre') as nombre,
           exists (select 1 from public.sharing_grants g
              where g.owner_user_id = m.user_id and g.household_id = m.household_id and g.tipo = 'saldo_total') as da_saldo,
           exists (select 1 from public.sharing_grants g
              where g.owner_user_id = m.user_id and g.household_id = m.household_id and g.tipo = 'resumen_mensual') as da_resumen,
           m.unido_en
      from public.household_members m
      join h on h.id = m.household_id
      left join public.profiles p on p.id = m.user_id
  )
  select mi.user_id, mi.nombre, mi.da_saldo, mi.da_resumen,
         case when mi.da_saldo or mi.user_id = auth.uid() then (
           select coalesce(sum(a.saldo_inicial + coalesce((
                    select sum(x.efecto) from (
                      select case t.tipo when 'ingreso' then t.monto else -t.monto end as efecto
                        from public.transactions t where t.account_id = a.id
                      union all
                      select t.monto from public.transactions t where t.to_account_id = a.id
                    ) x), 0)), 0)::bigint
             from public.accounts a
            where a.owner_user_id = mi.user_id and not a.archivada
              and a.tipo::text not in ('meta', 'ahorro', 'tarjeta')
         ) end,
         case when mi.da_resumen or mi.user_id = auth.uid() then (
           select coalesce(sum(t.monto), 0)::bigint from public.transactions t
            where t.owner_user_id = mi.user_id and t.tipo = 'ingreso' and t.fecha between p_desde and p_hasta
         ) end,
         case when mi.da_resumen or mi.user_id = auth.uid() then (
           select coalesce(sum(t.monto), 0)::bigint from public.transactions t
            where t.owner_user_id = mi.user_id and t.tipo = 'gasto' and t.fecha between p_desde and p_hasta
         ) end
    from miembros mi
   where (select id from h) is not null
   order by mi.unido_en;
$$;

revoke all on function public.resumen_hogar(date, date) from public, anon;
grant execute on function public.resumen_hogar(date, date) to authenticated;

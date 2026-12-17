-- "Gastado este mes" del total de los dos: cuenta lo que salió de las
-- cuentas, incluidos los pagos a tarjetas de crédito (pedido de Samuel,
-- 16-dic-2026: sus 3.000.000 pagados a Nu y Rappi no aparecían). Las compras
-- con tarjeta dejan de contarse aparte para no sumar dos veces.
-- Solo cambia la columna "gastos" de resumen_hogar.
--
-- Para revertir: volver a ejecutar 20261216000008_total_hogar_automatico.sql.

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
  select mi.user_id, mi.nombre, true, true,
         case when true then (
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
         case when true then (
           select coalesce(sum(t.monto), 0)::bigint from public.transactions t
            where t.owner_user_id = mi.user_id and t.tipo = 'ingreso' and t.fecha between p_desde and p_hasta
         ) end,
         case when true then (
           -- Lo que salió de verdad de sus cuentas: gastos pagados desde cuentas
           -- que no son tarjeta + pagos a tarjetas de crédito. Las compras con
           -- tarjeta se cuentan cuando se paga la tarjeta (sin contarlas dos veces).
           select coalesce(sum(t.monto), 0)::bigint
             from public.transactions t
             join public.accounts a on a.id = t.account_id
             left join public.accounts d on d.id = t.to_account_id
            where t.owner_user_id = mi.user_id and t.fecha between p_desde and p_hasta
              and a.tipo::text <> 'tarjeta'
              and (t.tipo = 'gasto' or (t.tipo = 'traspaso' and d.tipo::text = 'tarjeta'))
         ) end
    from miembros mi
   where (select id from h) is not null
   order by mi.unido_en;
$$;

revoke all on function public.resumen_hogar(date, date) from public, anon;
grant execute on function public.resumen_hogar(date, date) to authenticated;

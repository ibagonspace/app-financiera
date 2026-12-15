-- =====================================================================
-- Rendimiento: poner al día los pagos automáticos sin reintentar lo ya creado.
--
-- generar_recurrentes se llama en cada carga de Inicio, Mi dinero,
-- Compartido y Movimientos. Antes intentaba insertar TODAS las fechas desde
-- el inicio de cada regla (y "on conflict do nothing" descartaba las que ya
-- existían), pero los triggers de validación corrían igual en cada intento.
-- Ahora se salta con una búsqueda por índice las fechas que ya existen.
-- El resultado es idéntico; solo es más rápido.
-- =====================================================================
create or replace function public.generar_recurrentes(p_hasta date default current_date)
returns int language plpgsql security invoker set search_path = public as $$
declare r record; f date; k int; n int := 0; tid uuid; pct record; resto bigint; parte bigint;
begin
  for r in select * from public.recurring_rules where activa and fecha_inicio <= p_hasta loop
    k := 0;
    f := r.fecha_inicio;
    while f <= least(p_hasta, coalesce(r.fecha_fin, p_hasta)) loop
      if not exists (
        select 1 from public.transactions t
         where t.recurring_rule_id = r.id and t.fecha_ocurrencia = f
      ) then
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
      end if;
      k := k + 1;
      f := public.fecha_ocurrencia(r.fecha_inicio, r.frecuencia, k);
    end loop;
  end loop;
  return n;
end $$;

revoke all on function public.generar_recurrentes(date) from public, anon;
grant execute on function public.generar_recurrentes(date) to authenticated;

-- =====================================================================
--  Actualización 18: "Arma tu pinta" automática. Al guardar una prenda, la app
--  recorta su foto principal y la pone sola en la ruleta del catálogo.
--  Pega este archivo en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin perder datos.
-- =====================================================================

-- Recorte de la foto principal: dónde está, si va arriba o es pantalón, y su color.
alter table public.productos add column if not exists pinta jsonb;

-- Catálogo público: igual que en la actualización 16; cada prenda lleva además su recorte.
-- Nunca expone costos, clientes ni el precio de las piezas ya vendidas.
create or replace function public.catalogo_publico()
returns json
language sql stable security definer
set search_path = public
as $$
  select json_build_object(
    'tienda', (
      select json_build_object('nombre', nombre_tienda, 'whatsapp', whatsapp, 'instagram', instagram,
                               'eslogan', eslogan, 'info', info_catalogo,
                               'envios', envios, 'cambios', cambios, 'guia_tallas', guia_tallas,
                               'video', video_portada,
                               'sellos', sellos, 'frase', frase_prenda, 'campana', campana,
                               'pago', json_build_object('nequi', pago_nequi, 'titular', pago_titular,
                                                         'qr', pago_qr, 'otros', pago_otros))
      from public.ajustes where id = 1
    ),
    'asesores', coalesce((
      select json_agg(json_build_object('id', a.id, 'nombre', a.nombre, 'whatsapp', a.whatsapp) order by a.created_at)
      from public.asesores a where a.activo
    ), '[]'::json),
    'productos', coalesce((
      select json_agg(x order by x.created_at desc)
      from (
        -- created_at es la fecha en que la prenda salió al catálogo (su drop, si tiene).
        select p.id, p.nombre, p.descripcion, p.categoria, p.marca, p.precio, p.precio_antes,
               p.fotos, p.genero, p.pinta, coalesce(p.lanzamiento, p.created_at) as created_at,
               (
                 select json_agg(json_build_object('id', i.id, 'talla', i.talla, 'color', i.color,
                                                   'disponible', i.disponible)
                                 order by i.color, i.talla)
                 from public.inventario i
                 where i.producto_id = p.id and i.disponible > 0
               ) as variantes
        from public.productos p
        where p.activo and p.publicado
          and (p.lanzamiento is null or p.lanzamiento <= now())
          and exists (select 1 from public.inventario i where i.producto_id = p.id and i.disponible > 0)
      ) x
    ), '[]'::json),
    -- "Ya se fue": piezas agotadas que se vendieron en los últimos 30 días, o que
    -- están separadas (apartado activo). Solo nombre, foto y en cuántos días se fue;
    -- el precio solo de las separadas (pueden liberarse), nunca de las vendidas.
    'vendidas', coalesce((
      select json_agg(x order by x.fecha desc)
      from (
        select p.id, p.nombre, p.categoria, p.marca,
               case when s.fecha > now() - interval '30 days' then null else p.precio end as precio,
               p.genero, p.fotos[1:1] as fotos,
               case when s.fecha > now() - interval '30 days' then s.fecha else a.fecha end as fecha,
               case when s.fecha > now() - interval '30 days' then 'vendida' else 'separada' end as estado,
               -- Cuándo salió al catálogo: para mostrar en cuántos días se vendió.
               coalesce(p.lanzamiento, p.created_at) as publicada,
               -- Si quedan otras tallas: cuáles se agotaron vendiéndose y cuáles siguen.
               case when q.tallas <> '{}' then t.tallas end as tallas_vendidas,
               case when q.tallas <> '{}' then q.tallas end as quedan
        from public.productos p
        left join lateral (
          select max(v.fecha) as fecha
          from public.venta_items vi join public.ventas v on v.id = vi.venta_id
          where vi.producto_id = p.id and not v.anulada
        ) s on true
        left join lateral (
          select max(ap.fecha) as fecha
          from public.apartado_items ai join public.apartados ap on ap.id = ai.apartado_id
          where ai.producto_id = p.id and ap.estado = 'activo'
        ) a on true
        -- Tallas (y color, si tiene) que se vendieron este mes y ya no tienen unidades.
        left join lateral (
          select array(
            select distinct trim(i.talla || case when i.color <> '' then ' ' || i.color else '' end)
            from public.venta_items vi
            join public.ventas v on v.id = vi.venta_id
            join public.inventario i on i.id = vi.variante_id
            where vi.producto_id = p.id and not v.anulada
              and v.fecha > now() - interval '30 days' and i.disponible <= 0
            order by 1
          ) as tallas
        ) t on true
        -- Tallas que siguen disponibles.
        left join lateral (
          select array(
            select distinct trim(i.talla || case when i.color <> '' then ' ' || i.color else '' end)
            from public.inventario i
            where i.producto_id = p.id and i.disponible > 0
            order by 1
          ) as tallas
        ) q on true
        where p.activo and p.publicado
          and (p.lanzamiento is null or p.lanzamiento <= now())
          and (
            -- Agotada: vendida este mes o separada.
            (q.tallas = '{}' and (s.fecha > now() - interval '30 days' or a.fecha is not null))
            -- Sigue a la venta en otra talla, pero una talla se fue este mes.
            or (q.tallas <> '{}' and t.tallas <> '{}')
          )
        order by 8 desc
        limit 24
      ) x
    ), '[]'::json),
    'proximo_drop', (
      select json_build_object(
               'fecha', min(p.lanzamiento),
               'cantidad', count(*),
               'fotos', coalesce((array_agg(p.fotos[1] order by p.created_at)
                                  filter (where p.fotos[1] is not null))[1:4], '{}'))
      from public.productos p
      where p.activo and p.publicado
        and p.lanzamiento = (select min(q.lanzamiento) from public.productos q
                             where q.activo and q.publicado and q.lanzamiento > now())
      having count(*) > 0
    )
  );
$$;

grant execute on function public.catalogo_publico() to anon, authenticated;

notify pgrst, 'reload schema';

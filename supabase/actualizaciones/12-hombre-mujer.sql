-- =====================================================================
--  Actualización 12: ropa de hombre y de mujer.
--  Pega este archivo en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin perder datos.
-- =====================================================================

-- Para quién es la prenda: hombre, mujer o unisex (sale en las dos secciones).
alter table public.productos add column if not exists genero text
  check (genero in ('hombre', 'mujer', 'unisex'));

-- Primera clasificación automática (solo las prendas que aún no tienen):
-- por el nombre ("mujer" / "hombre") y las gorras como unisex.
update public.productos set genero = 'mujer'
  where genero is null and nombre ilike '%mujer%';
update public.productos set genero = 'hombre'
  where genero is null and nombre ilike '%hombre%';
update public.productos set genero = 'unisex'
  where genero is null and categoria ilike 'gorra%';

-- Catálogo público: fotos, precios, rebajas y tallas disponibles.
-- Nunca expone costos ni datos de clientes.
-- Las prendas con lanzamiento futuro no salen todavía: solo se anuncia el
-- próximo drop (fecha, cuántas prendas y unas fotos para el adelanto).
-- Para quién es la prenda: hombre, mujer o unisex (sale en las dos secciones).
alter table public.productos add column if not exists genero text
  check (genero in ('hombre', 'mujer', 'unisex'));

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
               p.fotos, p.genero, coalesce(p.lanzamiento, p.created_at) as created_at,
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

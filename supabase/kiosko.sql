/* =========================================================
   KIOSKO PEPSICO — permisos y lectura de 3PD

   Se corre UNA vez en el proyecto de Supabase de RECEPCION-INLO:
   SQL Editor → New query → pegar todo → Run.
   Se puede volver a correr: no borra datos.

   QUÉ AGREGA
     · tabla  kiosko_usuarios        quién entra al kiosko y qué ve
     · función kiosko_perfil         el perfil de quien inició sesión
     · función kiosko_vehiculos      los vehículos de PepsiCo (bodega J3) por canal
     · función kiosko_bodega         vehículos y muelles de J3, J4 o B9 (todos los canales)
     · funciones kiosko_admin_*      la pantalla "Usuarios y visión"

   QUÉ NO TOCA
     Ninguna tabla, regla ni usuario de RECEPCION-INLO cambia. El kiosko
     solo LEE. J4 y B9 salen solo por kiosko_bodega y solo a quien tenga la
     visión "bodegas.j4" o "bodegas.b9". No salen conductor, cédula, operarios ni cobros.
   ========================================================= */

create table if not exists public.kiosko_usuarios (
    id              uuid primary key references auth.users (id) on delete cascade,
    nombre          text not null default '',
    rol             text not null,
    secciones       text[] not null default '{}',
    activo          boolean not null default true,
    actualizado_en  timestamptz not null default now(),
    actualizado_por uuid
);

alter table public.kiosko_usuarios drop constraint if exists kiosko_usuarios_rol_check;
alter table public.kiosko_usuarios add constraint kiosko_usuarios_rol_check
    check (rol in ('administrador', 'gerencia', 'pepsico', 'maquila', '3pd'));

alter table public.kiosko_usuarios drop constraint if exists kiosko_usuarios_secciones_check;
alter table public.kiosko_usuarios add constraint kiosko_usuarios_secciones_check
    check (secciones <@ array[
        'mq.cumplimiento', 'mq.averias', 'mq.remisiones', 'mq.inventario', 'mq.vehiculos',
        '3pd.muelles', '3pd.vehiculos', '3pd.tiempos',
        'bodegas.j3', 'bodegas.j4', 'bodegas.b9'
    ]::text[]);

-- Cerrada por completo: solo se entra por las funciones de abajo.
alter table public.kiosko_usuarios enable row level security;
revoke all on public.kiosko_usuarios from anon, authenticated;


/* ---------- Quién está pidiendo ----------
   1. Si tiene fila en kiosko_usuarios, manda esa fila (inactivo = no entra).
   2. Si no, el administrador de RECEPCION-INLO entra como administrador,
      para que haya quién asigne los demás.
   3. Cualquier otro usuario NO entra hasta que el administrador le dé visión. */
create or replace function public.kiosko_perfil()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
    k      public.kiosko_usuarios;
    todas  constant text[] := array[
        'mq.cumplimiento', 'mq.averias', 'mq.remisiones', 'mq.inventario', 'mq.vehiculos',
        '3pd.muelles', '3pd.vehiculos', '3pd.tiempos',
        'bodegas.j3', 'bodegas.j4', 'bodegas.b9'];
begin
    if auth.uid() is null then return null; end if;

    select * into k from public.kiosko_usuarios where id = auth.uid();

    if found then
        if not k.activo then return null; end if;
        return jsonb_build_object(
            'nombre', k.nombre, 'rol', k.rol,
            'secciones', to_jsonb(case when k.rol = 'administrador' then todas else k.secciones end));
    end if;

    if public.es_admin() then
        return jsonb_build_object(
            'nombre', (select u.nombre from public.usuarios u where u.id = auth.uid()),
            'rol', 'administrador', 'secciones', to_jsonb(todas));
    end if;

    return null;
end
$$;

create or replace function public.kiosko_puede(variadic pedidas text[])
returns boolean
language sql stable security definer set search_path = public
as $$
    select coalesce(
        exists (select 1 from jsonb_array_elements_text(public.kiosko_perfil() -> 'secciones') s
                where s = any (pedidas)), false)
$$;


/* ---------- Lectura de vehículos de una bodega (interna) ----------
   oper     'J3', 'J4' o 'B9' (columna operacion de RECEPCION-INLO)
   segmento '3pd' → canal 3PD y "Otro"; 'mq' → canal MQ; null → todos los canales.
   Trae los activos de ahora y los que entraron entre `desde` y `hasta`,
   con el día operativo de 6 a 6 (igual que RECEPCION-INLO).
   No se da a nadie: solo la llaman kiosko_vehiculos y kiosko_bodega, que revisan la visión. */
create or replace function public.kiosko_leer(oper text, segmento text, desde date, hasta date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
    conf   jsonb;
    corte  int;
    ini    text;
    fin    text;
begin
    if desde is null or hasta is null or hasta < desde or hasta - desde > 92 then
        raise exception 'RANGO_INVALIDO' using errcode = '22023';
    end if;

    select c.datos into conf from public.config c where c.id = oper;
    corte := case when jsonb_typeof(conf -> 'horaCorte') = 'number'
                  then least(greatest((conf ->> 'horaCorte')::numeric, 0), 23)::int else 6 end;
    ini := to_char(desde, 'YYYY-MM-DD') || 'T' || lpad(corte::text, 2, '0') || ':00';
    fin := to_char(hasta + 1, 'YYYY-MM-DD') || 'T' || lpad(corte::text, 2, '0') || ':00';

    return jsonb_build_object(
        'bodega', oper,
        'corte', corte,
        'desde', desde,
        'hasta', hasta,
        'config', jsonb_build_object(
            'muelles', coalesce(conf -> 'muelles', '0'::jsonb),
            'primerMuelle', coalesce(conf -> 'primerMuelle', '1'::jsonb),
            'limitePatio', coalesce(conf -> 'limitePatio', '120'::jsonb),
            'capacidadDiaria', coalesce(conf -> 'capacidadDiaria', '0'::jsonb),
            -- Ubicaciones de almacenamiento (Configuración → Ocupación de bodega en RECEPCION-INLO).
            'posicionesTotales', coalesce(conf -> 'posicionesTotales', '0'::jsonb),
            'tipologias', coalesce((
                select jsonb_agg(jsonb_build_object('id', t -> 'id', 'nombre', t -> 'nombre', 'tiempos', t -> 'tiempos'))
                from jsonb_array_elements(case when jsonb_typeof(conf -> 'tipologias') = 'array'
                                               then conf -> 'tipologias' else '[]'::jsonb end) t), '[]'::jsonb)),
        -- Muelles ocupados por el otro canal: solo el número, para que el tablero no los muestre libres.
        'muellesOtroCanal', case when segmento is null then '[]'::jsonb else coalesce((
            select jsonb_agg(v.datos -> 'numeroMuelle')
            from public.vehiculos v
            where v.operacion = oper and v.datos ->> 'horaSalida' is null
              and (v.datos ->> 'ubicacion' = 'Muelle' or v.datos ->> 'destino' like 'Muelle%')
              and (upper(trim(coalesce(v.datos ->> 'canal', ''))) = 'MQ') <> (segmento = 'mq')), '[]'::jsonb) end,
        'vehiculos', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', v.id,
                'placa', v.datos -> 'placa',
                'canal', case when upper(trim(coalesce(v.datos ->> 'canal', ''))) = 'MQ' then 'MQ'
                              when upper(coalesce(v.datos ->> 'canal', '')) like '%3PD%' then '3PD'
                              else 'Otro' end,
                'canalTexto', v.datos -> 'canal',
                'horaEntrada', v.datos -> 'horaEntrada',
                'horaSalida', v.datos -> 'horaSalida',
                'programado', v.datos -> 'programado',
                'horaProgramacion', v.datos -> 'horaProgramacion',
                'ubicacion', v.datos -> 'ubicacion',
                'destino', coalesce(v.datos -> 'destino', v.datos -> 'muelle'),
                'numeroMuelle', v.datos -> 'numeroMuelle',
                'bahia', v.datos -> 'bahia',
                'tipo', v.datos -> 'tipo',
                'tipologia', v.datos -> 'tipologia',
                'tipologiaNombre', v.datos -> 'tipologiaNombre',
                'modalidad', v.datos -> 'modalidad',
                'avanceTipo', v.datos -> 'avanceTipo',
                'avance', v.datos -> 'avancePorcentaje',
                'sinCabezote', v.datos -> 'sinCabezote',
                'cancelado', v.datos -> 'cancelado',
                'llegoCancelado', v.datos -> 'cancelacion' -> 'llego',
                'motivoCancelacion', v.datos -> 'cancelacion' -> 'motivo',
                -- Del historial sale el tiempo en patio y en muelle: sin operarios ni textos.
                'historial', coalesce((
                    select jsonb_agg(jsonb_build_object('fecha', h -> 'fecha', 'tipo', h -> 'tipo', 'ubicacion', h -> 'ubicacion'))
                    from jsonb_array_elements(case when jsonb_typeof(v.datos -> 'historial') = 'array'
                                                   then v.datos -> 'historial' else '[]'::jsonb end) h
                    where h ->> 'tipo' in ('entrada', 'ubicacion', 'salida', 'cancelacion')), '[]'::jsonb)
            ) order by v.datos ->> 'horaEntrada' desc)
            from public.vehiculos v
            where v.operacion = oper
              and (segmento is null or (upper(trim(coalesce(v.datos ->> 'canal', ''))) = 'MQ') = (segmento = 'mq'))
              and (v.datos ->> 'horaSalida' is null
                   or (v.datos ->> 'horaEntrada' >= ini and v.datos ->> 'horaEntrada' < fin))), '[]'::jsonb)
    );
end
$$;


/* ---------- Vehículos de PepsiCo (J3) por canal ----------
   segmento '3pd' → canal 3PD y los que quedaron sin canal claro ("Otro")
   segmento 'mq'  → canal MQ (los que van o vienen de Maquila) */
create or replace function public.kiosko_vehiculos(segmento text, desde date, hasta date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
    if segmento = '3pd' then
        if not public.kiosko_puede('3pd.muelles', '3pd.vehiculos', '3pd.tiempos') then
            raise exception 'SIN_VISION' using errcode = '42501';
        end if;
    elsif segmento = 'mq' then
        if not public.kiosko_puede('mq.vehiculos') then
            raise exception 'SIN_VISION' using errcode = '42501';
        end if;
    else
        raise exception 'SEGMENTO_INVALIDO' using errcode = '22023';
    end if;
    return public.kiosko_leer('J3', segmento, desde, hasta);
end
$$;


/* ---------- Vehículos y muelles de una bodega (J3, J4 o B9), todos los canales ----------
   Pide la visión "bodegas.j3", "bodegas.j4" o "bodegas.b9". */
create or replace function public.kiosko_bodega(bodega text, desde date, hasta date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
    if bodega is null or upper(bodega) not in ('J3', 'J4', 'B9') then
        raise exception 'BODEGA_INVALIDA' using errcode = '22023';
    end if;
    if not public.kiosko_puede('bodegas.' || lower(bodega)) then
        raise exception 'SIN_VISION' using errcode = '42501';
    end if;
    return public.kiosko_leer(upper(bodega), null, desde, hasta);
end
$$;


/* ---------- Usuarios y visión (solo administrador del kiosko) ---------- */
create or replace function public.kiosko_admin_lista()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
    if coalesce(public.kiosko_perfil() ->> 'rol', '') <> 'administrador' then
        raise exception 'SIN_VISION' using errcode = '42501';
    end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', a.id, 'correo', a.email,
            'nombre', coalesce(k.nombre, u.nombre, ''),
            'rol', k.rol, 'secciones', to_jsonb(k.secciones), 'activo', k.activo,
            'asignado', k.id is not null,
            'rolRecepcion', u.rol,
            'yo', a.id = auth.uid()
        ) order by (k.id is null), coalesce(k.nombre, u.nombre, a.email))
        from auth.users a
        left join public.kiosko_usuarios k on k.id = a.id
        left join public.usuarios u on u.id = a.id), '[]'::jsonb);
end
$$;

create or replace function public.kiosko_admin_guardar(
    usuario uuid, nuevo_nombre text, nuevo_rol text, nuevas_secciones text[], nuevo_activo boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
    if coalesce(public.kiosko_perfil() ->> 'rol', '') <> 'administrador' then
        raise exception 'SIN_VISION' using errcode = '42501';
    end if;
    -- Que nadie se deje por fuera a sí mismo.
    if usuario = auth.uid() and (nuevo_rol <> 'administrador' or not coalesce(nuevo_activo, true)) then
        raise exception 'NO_A_SI_MISMO' using errcode = '22023';
    end if;
    insert into public.kiosko_usuarios as k (id, nombre, rol, secciones, activo, actualizado_por)
    values (usuario, trim(coalesce(nuevo_nombre, '')), nuevo_rol, coalesce(nuevas_secciones, '{}'),
            coalesce(nuevo_activo, true), auth.uid())
    on conflict (id) do update
    set nombre = excluded.nombre, rol = excluded.rol, secciones = excluded.secciones,
        activo = excluded.activo, actualizado_en = now(), actualizado_por = auth.uid();
end
$$;

revoke all on function public.kiosko_perfil() from public, anon;
revoke all on function public.kiosko_puede(text[]) from public, anon, authenticated;
revoke all on function public.kiosko_vehiculos(text, date, date) from public, anon;
revoke all on function public.kiosko_leer(text, text, date, date) from public, anon, authenticated;
revoke all on function public.kiosko_bodega(text, date, date) from public, anon;
revoke all on function public.kiosko_admin_lista() from public, anon;
revoke all on function public.kiosko_admin_guardar(uuid, text, text, text[], boolean) from public, anon;
grant execute on function public.kiosko_perfil() to authenticated;
grant execute on function public.kiosko_vehiculos(text, date, date) to authenticated;
grant execute on function public.kiosko_bodega(text, date, date) to authenticated;
grant execute on function public.kiosko_admin_lista() to authenticated;
grant execute on function public.kiosko_admin_guardar(uuid, text, text, text[], boolean) to authenticated;

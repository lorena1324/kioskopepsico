# Posiciones ocupadas de J3 (función `kiosko-ocupacion`)

El kiosko muestra las posiciones de J3 ocupadas sobre las **ubicaciones totales**
que se configuran en RECEPCION-INLO (Configuración → Ocupación de bodega; si no
hay, las 1.852 de `POSICIONES_J3` en `public/js/config.js`).

Las ocupadas las cuenta esta función en el inventario diario del WMS de Iztech
(`User.BI.InventoryDaily`), en el último corte de J3: suma `InventoryItemCount`
(estibas) de las secciones cuyo nombre empieza por **Almacenamiento**
("Almacenamiento", "Almacenamiento 1,60"). Picking, Recibo, Averías y BQUILLA
no ocupan posición. Iztech no publica la ubicación de cada saldo, por eso se
cuentan estibas y no ubicaciones.

Usa el mismo secreto `IZTECH_TOKEN` que la función de picking de RECEPCION-INLO.
Al navegador solo le llegan totales por sección, nunca el inventario ni el token.

## Publicarla (una vez, en el proyecto de Supabase de RECEPCION-INLO)

1. Supabase → *Edge Functions* → *Deploy a new function* → *Via Editor*.
2. Nombre de la función: `kiosko-ocupacion`.
3. Borrar el ejemplo, pegar todo `supabase/functions/kiosko-ocupacion/index.ts` → *Deploy*.
4. En *Details* / *Settings* de la función, apagar *Verify JWT with legacy secret*
   (igual que la de picking: la función revisa sola la sesión con `kiosko_perfil`).

Si Supabase la deja con otro nombre, cambiar `FUNCION_OCUPACION` en `public/js/config.js`.

Si cambian las posiciones ofrecidas, cambiar `POSICIONES_J3`.

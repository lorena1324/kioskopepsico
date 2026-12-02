# Posiciones ocupadas de J3 (función `kiosko-ocupacion`)

El kiosko muestra las posiciones de J3 ocupadas sobre las **1.852 ofrecidas**
(`POSICIONES_J3` en `public/js/config.js`). Las ocupadas las cuenta esta función
en el saldo de inventario del WMS de Iztech (`User.BI.InventoryBalance`):
ubicaciones de la bodega J3 con mercancía. Una ubicación con varias referencias
cuenta una sola vez; con saldo 0 está libre.

Usa el mismo secreto `IZTECH_TOKEN` que la función de picking de RECEPCION-INLO.
Al navegador solo le llega el número, nunca el inventario ni el token.

## Publicarla (una vez, en el proyecto de Supabase de RECEPCION-INLO)

1. Supabase → *Edge Functions* → *Deploy a new function* → *Via Editor*.
2. Nombre de la función: `kiosko-ocupacion`.
3. Borrar el ejemplo, pegar todo `supabase/functions/kiosko-ocupacion/index.ts` → *Deploy*.
4. En *Details* / *Settings* de la función, apagar *Verify JWT with legacy secret*
   (igual que la de picking: la función revisa sola la sesión con `kiosko_perfil`).

Si Supabase la deja con otro nombre, cambiar `FUNCION_OCUPACION` en `public/js/config.js`.

Si cambian las posiciones ofrecidas, cambiar `POSICIONES_J3`.

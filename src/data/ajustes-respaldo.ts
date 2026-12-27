// Cambios urgentes mientras Supabase no está disponible (modo respaldo).
//
// Se aplican SOLO cuando la web se publica con la copia de respaldo (ver
// src/lib/respaldo.ts). Cuando Supabase vuelva, hay que hacer estos mismos
// cambios en el panel y dejar esta lista vacía: con Supabase disponible la
// web usa siempre los datos del panel y esta lista no se aplica.
//
// Ejemplos:
//   "SK-EVSB01-A": { precio: 120 },                       // cambiar precio
//   "SK-EVSB01-A": { descripcion: "Texto nuevo..." },     // cambiar descripción
//   "SK-EVSB01-A": { ocultar: true },                     // quitar de la web
import type { Producto } from "./catalog";

export const AJUSTES_RESPALDO: {
  productos: Record<string, Partial<Producto> & { ocultar?: boolean }>;
} = {
  productos: {},
};

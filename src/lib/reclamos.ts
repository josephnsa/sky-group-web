import { supabase } from "./supabase";

export interface DatosReclamo {
  tipo: string;
  nombre: string;
  documento: string;
  domicilio: string;
  telefono: string;
  correo: string;
  apoderado?: string;
  tipoBien: string;
  descripcionBien: string;
  monto?: string;
  detalle: string;
  pedido: string;
}

// Forma real de una fila en Supabase (columnas en snake_case) — distinta a
// `DatosReclamo`, que es el shape del formulario (camelCase, viene de
// FormData). No se derivan una de la otra a propósito, para no arrastrar
// nombres de campo equivocados de un lado al otro.
export interface Reclamo {
  id: string;
  codigo: string;
  tipo: string;
  nombre: string;
  documento: string;
  domicilio: string;
  telefono: string;
  correo: string;
  apoderado: string | null;
  tipo_bien: string;
  descripcion_bien: string;
  monto: number | null;
  detalle: string;
  pedido: string;
  estado: "pendiente" | "atendido";
  creado_en: string;
}

// Código generado acá (no por la base de datos) — un visitante anónimo no
// tiene permiso de leer de vuelta la fila que acaba de insertar (ver RLS en
// docs/migracion-reclamos-supabase.sql), así que el código tiene que
// conocerse ANTES del insert para poder mostrárselo de inmediato.
export function generarCodigo(): string {
  const fecha = new Date();
  const marca =
    fecha.getFullYear().toString() +
    String(fecha.getMonth() + 1).padStart(2, "0") +
    String(fecha.getDate()).padStart(2, "0") +
    "-" +
    String(fecha.getHours()).padStart(2, "0") +
    String(fecha.getMinutes()).padStart(2, "0") +
    String(fecha.getSeconds()).padStart(2, "0");
  const azar = Math.random().toString(16).slice(2, 6).toUpperCase();
  return `REC-${marca}-${azar}`;
}

// Envía un reclamo/queja nuevo. Devuelve el código de seguimiento que hay
// que mostrarle al cliente — la ley exige entregarlo de inmediato.
export async function enviarReclamo(datos: DatosReclamo, codigo = generarCodigo()): Promise<string> {
  // Si la base de datos no responde en 15 s, se pasa al respaldo (correo/WhatsApp).
  const limite = new Promise<{ error: Error }>((r) => setTimeout(() => r({ error: new Error("Sin respuesta") }), 15_000));
  const insercion = supabase.from("reclamos").insert({
    codigo,
    tipo: datos.tipo,
    nombre: datos.nombre,
    documento: datos.documento,
    domicilio: datos.domicilio,
    telefono: datos.telefono,
    correo: datos.correo,
    apoderado: datos.apoderado || null,
    tipo_bien: datos.tipoBien,
    descripcion_bien: datos.descripcionBien,
    monto: datos.monto ? Number(datos.monto) : null,
    detalle: datos.detalle,
    pedido: datos.pedido,
  });
  const { error } = await Promise.race([insercion, limite]);
  if (error) throw error;
  return codigo;
}

// ---------------------------------------------------------------------------
// Respaldo: si la base de datos no está disponible, el reclamo igual queda
// registrado. Se le entrega al cliente su código y su hoja de reclamación, la
// puede enviar por correo o WhatsApp, y queda guardada en su navegador para
// reintentar el registro en la base de datos en su próxima visita.
const CLAVE_PENDIENTES = "sky-reclamos-pendientes";

export function hojaDeReclamacion(datos: DatosReclamo, codigo: string): string {
  const fecha = new Date().toLocaleString("es-PE", { dateStyle: "long", timeStyle: "short" });
  return [
    "HOJA DE RECLAMACIÓN – SKY GROUP SAC",
    `Código: ${codigo}`,
    `Fecha: ${fecha}`,
    `Tipo: ${datos.tipo}`,
    "",
    "1. Consumidor",
    `Nombre: ${datos.nombre}`,
    `Documento: ${datos.documento}`,
    `Domicilio: ${datos.domicilio}`,
    `Teléfono: ${datos.telefono}`,
    `Correo: ${datos.correo}`,
    ...(datos.apoderado ? [`Padre, madre o apoderado: ${datos.apoderado}`] : []),
    "",
    "2. Bien contratado",
    `Tipo: ${datos.tipoBien}`,
    `Descripción: ${datos.descripcionBien}`,
    ...(datos.monto ? [`Monto reclamado: S/ ${datos.monto}`] : []),
    "",
    "3. Detalle",
    datos.detalle,
    "",
    "Pedido del consumidor:",
    datos.pedido,
  ].join("\n");
}

export function guardarPendiente(datos: DatosReclamo, codigo: string) {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE_PENDIENTES) ?? "[]");
    lista.push({ codigo, datos });
    localStorage.setItem(CLAVE_PENDIENTES, JSON.stringify(lista));
  } catch {
    // sin almacenamiento disponible: queda el envío por correo/WhatsApp
  }
}

/** Reintenta registrar en la base de datos los reclamos que quedaron pendientes. */
export async function reintentarPendientes() {
  let lista: { codigo: string; datos: DatosReclamo }[] = [];
  try {
    lista = JSON.parse(localStorage.getItem(CLAVE_PENDIENTES) ?? "[]");
  } catch {
    return;
  }
  if (!lista.length) return;
  const quedan = [];
  for (const r of lista) {
    try {
      await enviarReclamo(r.datos, r.codigo);
    } catch {
      quedan.push(r);
    }
  }
  if (quedan.length) localStorage.setItem(CLAVE_PENDIENTES, JSON.stringify(quedan));
  else localStorage.removeItem(CLAVE_PENDIENTES);
}

export const reclamosAdmin = {
  async listar(): Promise<Reclamo[]> {
    const { data, error } = await supabase
      .from("reclamos")
      .select("*")
      .order("creado_en", { ascending: false });
    if (error) throw error;
    return data;
  },
  async marcarEstado(id: string, estado: "pendiente" | "atendido") {
    const { error } = await supabase.from("reclamos").update({ estado }).eq("id", id);
    if (error) throw error;
  },
};

// Modo respaldo: publicar la web aunque Supabase no responda.
//
// En cada publicación normal se guarda en la web una copia de los datos con
// los que se armó (/datos/catalogo.json, /datos/configuracion.json,
// /datos/catalogos.json). Si en una publicación siguiente Supabase no está
// disponible (pausado, restringido o caído), la web se arma con esa última
// copia y con las fotos ya publicadas en sky.com.pe/img/, en vez de cancelar
// la publicación o quedarse con textos por defecto.
//
// Solo se usa al construir (import.meta.env.SSR), nunca en el navegador.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CARPETA_TEMPORAL } from "./imagenes-locales";

const SITIO = "https://www.sky.com.pe";
export const CARPETA_DATOS = path.join(process.cwd(), "node_modules", ".cache", "sky-datos");

/** Guarda una copia de los datos para publicarla en /datos/<nombre>.json. */
export async function guardarRespaldo(nombre: string, datos: unknown) {
  await mkdir(CARPETA_DATOS, { recursive: true });
  await writeFile(path.join(CARPETA_DATOS, `${nombre}.json`), JSON.stringify(datos));
}

/**
 * Lee la copia publicada en la web. Si todavía no existe, usa la copia inicial
 * del repositorio (src/data/respaldo-inicial/, tomada el 2026-12-23), o null.
 */
export async function leerRespaldo<T = any>(nombre: string): Promise<T | null> {
  try {
    const r = await fetch(`${SITIO}/datos/${nombre}.json?t=${Date.now()}`, { signal: AbortSignal.timeout(30_000) });
    if (r.ok) return (await r.json()) as T;
  } catch {
    // se intenta con la copia inicial
  }
  try {
    return JSON.parse(await readFile(path.join(process.cwd(), "src", "data", "respaldo-inicial", `${nombre}.json`), "utf8")) as T;
  } catch {
    return null;
  }
}

/** Descarga de la web publicada los archivos /img/... para incluirlos en la nueva publicación. */
export async function traerArchivosPublicados(rutas: (string | null | undefined)[]) {
  const unicas = [...new Set(rutas.filter((r): r is string => !!r && r.startsWith("/img/")))];
  let faltan = 0;
  for (let i = 0; i < unicas.length; i += 8) {
    await Promise.all(
      unicas.slice(i, i + 8).map(async (ruta) => {
        try {
          const r = await fetch(SITIO + ruta, { signal: AbortSignal.timeout(120_000) });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const destino = path.join(CARPETA_TEMPORAL, ruta.slice("/img/".length));
          await mkdir(path.dirname(destino), { recursive: true });
          await writeFile(destino, Buffer.from(await r.arrayBuffer()));
        } catch {
          faltan++;
        }
      }),
    );
  }
  if (faltan) console.warn(`[respaldo] ${faltan} de ${unicas.length} archivos publicados no se pudieron traer.`);
}

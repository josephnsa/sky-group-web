// Copia local de las fotos subidas desde el panel (solo al construir la web).
//
// Las fotos que se suben desde el panel quedan en Supabase Storage, y Supabase
// las entrega con la cabecera `x-robots-tag: none`: Google no las puede mostrar
// en Google Imágenes. Además llegan tal cual se subieron (PNG de 3 MB o más).
// Al construir, cada foto se descarga una vez, se convierte a WebP liviano y se
// guarda en una carpeta temporal; la integración de astro.config.mjs la copia
// a la web publicada (/img/...). Así la foto se sirve desde sky.com.pe, sin
// esa cabecera, y pesa mucho menos.
//
// Si una foto no se puede descargar o convertir, se deja la URL original de
// Supabase: el producto nunca se queda sin foto.
//
// Este archivo usa módulos de Node (fs, sharp): solo se importa con
// `import.meta.env.SSR` desde src/data/catalog.ts, nunca en el navegador.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export const CARPETA_TEMPORAL = path.join(process.cwd(), "node_modules", ".cache", "sky-imagenes");
const PREFIJO_WEB = "/img";
const MARCA_SUPABASE = "/storage/v1/object/public/";

const enCurso = new Map<string, Promise<string>>();

// Pocas descargas a la vez para no saturar Supabase ni la memoria del build.
let activas = 0;
const cola: (() => void)[] = [];
async function turno<T>(tarea: () => Promise<T>): Promise<T> {
  if (activas >= 6) await new Promise<void>((r) => cola.push(r));
  activas++;
  try {
    return await tarea();
  } finally {
    activas--;
    cola.shift()?.();
  }
}

function nombreSeguro(texto: string) {
  return (
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 70)
      .replace(/(^-+|-+$)/g, "") || "imagen"
  );
}

export function esDeSupabase(url: string | null | undefined): url is string {
  return !!url && /^https?:\/\//.test(url) && url.includes(MARCA_SUPABASE);
}

interface Opciones {
  carpeta: "productos" | "categorias" | "carrusel";
  nombre: string; // texto descriptivo para el nombre del archivo (ayuda a Google Imágenes)
  ancho: number; // ancho máximo en píxeles
  formato?: "webp" | "jpg"; // jpg solo para la vista previa al compartir (WhatsApp, Facebook)
}

export function localizar(url: string, { carpeta, nombre, ancho, formato = "webp" }: Opciones): Promise<string> {
  if (!esDeSupabase(url)) return Promise.resolve(url);
  const huella = createHash("sha1").update(url).digest("hex").slice(0, 10);
  const archivo = `${nombreSeguro(nombre)}-${huella}${formato === "jpg" ? "-compartir.jpg" : ".webp"}`;
  const clave = `${carpeta}/${archivo}`;
  const previa = enCurso.get(clave);
  if (previa) return previa;

  const promesa = turno(async () => {
    try {
      // Hasta 3 intentos: una falla pasajera de red no deja la foto en Supabase.
      let original: Buffer | undefined;
      for (let intento = 1; !original; intento++) {
        try {
          const respuesta = await fetch(url, { signal: AbortSignal.timeout(60_000) });
          if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
          original = Buffer.from(await respuesta.arrayBuffer());
        } catch (e) {
          if (intento >= 3) throw e;
          await new Promise((r) => setTimeout(r, 2_000 * intento));
        }
      }
      let imagen = sharp(original, { failOn: "none" }).rotate().resize({ width: ancho, withoutEnlargement: true });
      imagen =
        formato === "jpg"
          ? imagen.flatten({ background: "#ffffff" }).jpeg({ quality: 82, mozjpeg: true })
          : imagen.webp({ quality: 80 });
      const salida = await imagen.toBuffer();
      await mkdir(path.join(CARPETA_TEMPORAL, carpeta), { recursive: true });
      await writeFile(path.join(CARPETA_TEMPORAL, carpeta, archivo), salida);
      return `${PREFIJO_WEB}/${clave}`;
    } catch (e) {
      console.warn(`[imagenes-locales] Se deja la foto en Supabase (${(e as Error).message}): ${url}`);
      return url;
    }
  });
  enCurso.set(clave, promesa);
  return promesa;
}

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
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import path from "node:path";
import sharp from "sharp";

export const CARPETA_TEMPORAL = path.join(process.cwd(), "node_modules", ".cache", "sky-imagenes");
export const ARCHIVO_DATOS = path.join(process.cwd(), "node_modules", ".cache", "sky-datos", "catalogo.json");
const SITIO = "https://www.sky.com.pe";

export async function guardarDatosNavegador(datos: unknown) {
  await mkdir(path.dirname(ARCHIVO_DATOS), { recursive: true });
  await writeFile(ARCHIVO_DATOS, JSON.stringify(datos));
}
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
  carpeta: "productos" | "categorias" | "carrusel" | "catalogos";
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
      // Si la web publicada ya tiene esta foto convertida (mismo nombre = misma
      // foto), se reutiliza: no se vuelve a descargar de Supabase en cada
      // publicación. Solo las fotos nuevas o cambiadas salen de Supabase.
      try {
        const publicada = await fetch(`${SITIO}${PREFIJO_WEB}/${clave}`, { signal: AbortSignal.timeout(20_000) });
        if (publicada.ok && (publicada.headers.get("content-type") ?? "").startsWith("image/")) {
          await mkdir(path.join(CARPETA_TEMPORAL, carpeta), { recursive: true });
          await writeFile(path.join(CARPETA_TEMPORAL, carpeta, archivo), Buffer.from(await publicada.arrayBuffer()));
          return `${PREFIJO_WEB}/${clave}`;
        }
      } catch {
        // Si no se puede leer la web publicada, se descarga de Supabase.
      }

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

// ---------------------------------------------------------------------------
// Videos y PDF (fichas técnicas, catálogos) subidos desde el panel: también se
// copian a sky.com.pe al publicar, para que los visitantes nunca los descarguen
// de Supabase. Los videos se comprimen con ffmpeg (720p, H.264) si está
// instalado; si no, se copian tal cual. Igual que con las fotos, si la web
// publicada ya tiene la copia, se reutiliza y no se descarga de Supabase.
const ejecutar = promisify(execFile);
let hayFfmpeg: Promise<boolean> | undefined;
function ffmpegDisponible() {
  hayFfmpeg ??= ejecutar("ffmpeg", ["-version"]).then(
    () => true,
    () => false,
  );
  return hayFfmpeg;
}

async function comprimirVideo(original: Buffer): Promise<Buffer> {
  if (!(await ffmpegDisponible())) return original;
  const base = path.join(tmpdir(), `sky-video-${createHash("sha1").update(original).digest("hex").slice(0, 12)}`);
  try {
    await writeFile(`${base}-in`, original);
    await ejecutar(
      "ffmpeg",
      ["-y", "-i", `${base}-in`, "-vf", "scale='min(1280,iw)':-2", "-c:v", "libx264", "-preset", "medium", "-crf", "27",
        "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", `${base}-out.mp4`],
      { timeout: 10 * 60_000 },
    );
    const salida = await readFile(`${base}-out.mp4`);
    return salida.length > 0 && salida.length < original.length ? salida : original;
  } catch (e) {
    console.warn(`[imagenes-locales] No se pudo comprimir un video (${(e as Error).message}); se copia tal cual.`);
    return original;
  } finally {
    await rm(`${base}-in`, { force: true });
    await rm(`${base}-out.mp4`, { force: true });
  }
}

export function localizarArchivo(url: string | undefined, { carpeta, nombre }: { carpeta: string; nombre: string }): Promise<string | undefined> {
  if (!url || !esDeSupabase(url)) return Promise.resolve(url);
  const extOriginal = (url.split("?")[0].split(".").pop() ?? "").toLowerCase();
  const esVideo = ["mp4", "mov", "webm", "m4v", "avi", "mkv", "3gp"].includes(extOriginal);
  const ext = esVideo ? "mp4" : extOriginal || "bin";
  const huella = createHash("sha1").update(url).digest("hex").slice(0, 10);
  const archivo = `${nombreSeguro(nombre)}-${huella}.${ext}`;
  const clave = `${carpeta}/${archivo}`;
  const previa = enCurso.get(clave);
  if (previa) return previa;
  const promesa = turno(async () => {
    try {
      let datos: Buffer | undefined;
      try {
        const publicada = await fetch(`${SITIO}${PREFIJO_WEB}/${clave}`, { signal: AbortSignal.timeout(60_000) });
        const tipo = publicada.headers.get("content-type") ?? "";
        if (publicada.ok && !tipo.startsWith("text/html")) datos = Buffer.from(await publicada.arrayBuffer());
      } catch {
        // se descarga de Supabase
      }
      if (!datos) {
        for (let intento = 1; !datos; intento++) {
          try {
            const r = await fetch(url, { signal: AbortSignal.timeout(5 * 60_000) });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            datos = Buffer.from(await r.arrayBuffer());
          } catch (e) {
            if (intento >= 3) throw e;
            await new Promise((r) => setTimeout(r, 2_000 * intento));
          }
        }
        if (esVideo) datos = await comprimirVideo(datos);
      }
      await mkdir(path.join(CARPETA_TEMPORAL, carpeta), { recursive: true });
      await writeFile(path.join(CARPETA_TEMPORAL, carpeta, archivo), datos);
      return `${PREFIJO_WEB}/${clave}`;
    } catch (e) {
      console.warn(`[imagenes-locales] Se deja el archivo en Supabase (${(e as Error).message}): ${url}`);
      return url;
    }
  });
  enCurso.set(clave, promesa);
  return promesa;
}

// ---------------------------------------------------------------------------
// Imagen para la vista previa al compartir el enlace del inicio (WhatsApp,
// Facebook): la primera diapositiva del carrusel, recortada a 1200 x 630 (la
// proporción que usan esas apps) y en JPG. El nombre lleva una huella del
// contenido: si cambia la diapositiva, cambia el archivo y WhatsApp no muestra
// la anterior guardada.
export async function crearImagenCompartir(src: string | undefined, nombre: string): Promise<string | undefined> {
  if (!src) return undefined;
  try {
    let datos: Buffer;
    if (src.startsWith(`${PREFIJO_WEB}/`)) datos = await readFile(path.join(CARPETA_TEMPORAL, src.slice(PREFIJO_WEB.length + 1)));
    else if (src.startsWith("/")) datos = await readFile(path.join(process.cwd(), "public", src));
    else {
      const r = await fetch(src, { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      datos = Buffer.from(await r.arrayBuffer());
    }
    const salida = await sharp(datos, { failOn: "none" })
      .rotate()
      .resize({ width: 1200, height: 630, fit: "cover", position: "centre" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    const archivo = `${nombreSeguro(nombre)}-${createHash("sha1").update(salida).digest("hex").slice(0, 10)}.jpg`;
    await mkdir(path.join(CARPETA_TEMPORAL, "compartir"), { recursive: true });
    await writeFile(path.join(CARPETA_TEMPORAL, "compartir", archivo), salida);
    return `${PREFIJO_WEB}/compartir/${archivo}`;
  } catch (e) {
    console.warn(`[imagenes-locales] No se pudo crear la imagen para compartir (${(e as Error).message}).`);
    return undefined;
  }
}

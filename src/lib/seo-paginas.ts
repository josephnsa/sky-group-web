// Datos para buscadores que se calculan al construir la web publicada:
//
// - Fecha de último cambio de cada producto (para <lastmod> del mapa del sitio).
//   La base de datos no guarda cuándo se editó un producto, así que se compara
//   una huella de sus datos con la de la última publicación (que se publica en
//   /seo-paginas.json): si cambió, la fecha es la de esta publicación; si no,
//   se conserva la anterior.
// - Fotos de cada producto (para <image:image> del mapa del sitio).
// - Lista de páginas que cambiaron en esta publicación: el flujo de GitHub
//   Actions se la envía a Bing por IndexNow después de publicar.
//
// El archivo queda en una carpeta temporal; astro.config.mjs lo usa para el
// mapa del sitio y lo copia a la web como /seo-paginas.json.
// Solo se importa al construir (import.meta.env.SSR), nunca en el navegador.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const SITIO = "https://www.sky.com.pe";
export const ARCHIVO_SEO = path.join(process.cwd(), "node_modules", ".cache", "sky-seo", "seo-paginas.json");

interface Pagina {
  h: string; // huella de los datos
  fecha: string; // ISO, último cambio
  img: string[]; // URLs absolutas de las fotos
  titulo: string;
}

interface ProductoSeo {
  sku: string;
  nombre: string;
  imagen: string;
  imagenes?: string[];
}

const absoluta = (u: string) => (u.startsWith("/") ? SITIO + u : u);

async function publicacionAnterior(): Promise<Record<string, Pagina>> {
  try {
    const r = await fetch(`${SITIO}/seo-paginas.json?t=${Date.now()}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return {};
    return ((await r.json()) as { paginas?: Record<string, Pagina> }).paginas ?? {};
  } catch {
    return {};
  }
}

export async function guardarSeoPaginas(productos: (ProductoSeo & Record<string, unknown>)[]) {
  const anterior = await publicacionAnterior();
  const ahora = new Date().toISOString();
  const paginas: Record<string, Pagina> = {};
  const cambiadas: string[] = [];

  for (const p of productos) {
    const url = `${SITIO}/producto/${p.sku}/`;
    const h = createHash("sha1").update(JSON.stringify(p)).digest("hex").slice(0, 16);
    const previa = anterior[url];
    const cambio = !previa || previa.h !== h;
    if (cambio) cambiadas.push(url);
    const img = [p.imagen, ...(p.imagenes ?? [])]
      .filter((u) => u && !u.endsWith(".svg"))
      .map(absoluta)
      .filter((u) => u.startsWith(SITIO)); // solo las que Google puede mostrar
    paginas[url] = { h, fecha: cambio ? ahora : previa.fecha, img, titulo: p.nombre };
  }

  // Si cambió algún producto, también cambian el inicio y el catálogo.
  if (cambiadas.length) cambiadas.push(`${SITIO}/`, `${SITIO}/catalogo/`);

  await mkdir(path.dirname(ARCHIVO_SEO), { recursive: true });
  await writeFile(ARCHIVO_SEO, JSON.stringify({ generado: ahora, paginas, cambiadas }));
}

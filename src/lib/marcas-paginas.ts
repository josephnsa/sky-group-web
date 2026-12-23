// Páginas de marca (/marca/<slug>/): una página por marca con todos sus
// productos, para que quien busque la marca en Google (por ejemplo
// "SK-PRO ROADSAFE" o "TACPRO focos LED") llegue a una página propia y no
// solo a un filtro del catálogo, que Google no indexa.
//
// Se arman con las marcas de src/consts.ts (logo y descripción) y con las
// marcas reales de los productos. Los nombres se comparan sin mayúsculas ni
// símbolos ("SPORTSº" = "SPORTS"). Una marca sin productos no tiene página.
import { MARCAS } from "../consts";
import { esSinMarca } from "./marca";

export interface PaginaMarca {
  slug: string;
  nombre: string;
  logo?: string;
  desc?: string;
  claves: string[]; // marcas de producto (normalizadas) que entran en la página
}

export const claveMarca = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
const slugMarca = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

function definidas(): PaginaMarca[] {
  const lista: PaginaMarca[] = [];
  for (const m of MARCAS) {
    const lineas = "lineas" in m && m.lineas ? m.lineas : [];
    // SKY reúne su marca y sus líneas (SKY ACCESSORIES, SKY EQUIPMENT).
    lista.push({
      slug: slugMarca(m.nombre),
      nombre: m.nombre,
      logo: m.logo,
      desc: m.desc,
      claves: [m.nombre, ...lineas.map((l) => l.nombre)].map(claveMarca),
    });
    for (const l of lineas) {
      lista.push({ slug: slugMarca(l.nombre), nombre: l.nombre, logo: l.logo, desc: l.desc, claves: [claveMarca(l.nombre)] });
    }
  }
  return lista;
}

/** Páginas de marca que tienen al menos un producto. */
export function paginasDeMarca<P extends { marca: string }>(productos: P[]) {
  const paginas = definidas();
  // Marcas de productos que no están en consts.ts: también tienen su página.
  const conocidas = new Set(paginas.flatMap((p) => p.claves));
  const extra = new Map<string, string>();
  for (const p of productos) {
    if (esSinMarca(p.marca)) continue;
    const c = claveMarca(p.marca);
    if (c && !conocidas.has(c) && !extra.has(c)) extra.set(c, p.marca.trim());
  }
  for (const [c, nombre] of extra) paginas.push({ slug: slugMarca(nombre), nombre, claves: [c] });

  return paginas
    .map((pagina) => ({
      ...pagina,
      productos: productos.filter((p) => !esSinMarca(p.marca) && pagina.claves.includes(claveMarca(p.marca))),
    }))
    .filter((p) => p.productos.length > 0);
}

/** Dirección de la página de una marca de producto, o null si no tiene. */
export function urlMarca<P extends { marca: string }>(marca: string, productos: P[]): string | null {
  if (esSinMarca(marca)) return null;
  const c = claveMarca(marca);
  const paginas = paginasDeMarca(productos);
  // La página más específica: la que tiene solo esa marca, si existe.
  const pagina = paginas.find((p) => p.claves.length === 1 && p.claves[0] === c) ?? paginas.find((p) => p.claves.includes(c));
  return pagina ? `/marca/${pagina.slug}/` : null;
}

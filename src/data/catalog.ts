// Fuente de datos del catálogo — ahora viene de Supabase (tablas `categorias`
// y `productos`, ver docs/panel-administracion.md) en vez de un array
// hardcodeado. Se trae UNA vez, con top-level `await`, al cargar este módulo
// — como las importaciones de ES modules resuelven completo (incluyendo sus
// propios top-level `await`) antes de que seguir el módulo que las importa,
// ninguna página/componente que ya usaba `productos`/`getCategorias()` de
// forma síncrona necesitó cambiar.
import { supabase } from "../lib/supabase";

// Dónde aparece un producto: su categoría principal (la de la tabla
// productos, que define la ruta de la ficha) y las adicionales de la tabla
// producto_categorias (docs/migracion-multicategoria.sql).
export interface Ubicacion {
  categoria: string;
  categoriaSlug: string;
  subcategoria: string;
  tipo?: string;
}

export interface Producto {
  sku: string;
  categoria: string;
  // Slug real de la categoría (columna categoria_slug). Las páginas de
  // categoría filtran por esto y no por slugify(nombre): si desde el admin se
  // renombra una categoría, el slug no cambia y antes sus productos
  // desaparecían de /catalogo/<slug>.
  categoriaSlug: string;
  subcategoria: string;
  // Tercer nivel del Excel del cliente ("PRODUCTOS (SUB SUB)"), opcional.
  tipo?: string;
  nombre: string;
  marca: string;
  // La mayoría de productos no tiene precio cargado (se cotiza por
  // WhatsApp) — opcional a propósito, no es un dato obligatorio del
  // catálogo.
  precio?: number; // soles, sin símbolo
  precioAnterior?: number; // si hay descuento (solo tiene sentido si hay precio)
  imagen: string; // ruta dentro de /public, URL de Supabase Storage, o el placeholder
  imagenes?: string[]; // fotos adicionales (galería) — la primera de `imagen` no se repite acá
  video?: string; // URL de video del producto (Supabase Storage), opcional
  enlaceConoceMas?: string; // botón "¡Conoce más!": TikTok/YouTube se abre en modal, otro enlace en pestaña nueva
  fichaTecnicaUrl?: string; // PDF descargable con la ficha técnica, opcional
  imagenCompartir?: string; // versión JPG de la foto principal para la vista previa al compartir (solo en la web publicada)
  descripcion: string;
  destacado?: boolean;
  compatibilidad?: string[]; // modelos/vehículos compatibles, ej. "Toyota Yaris 2015-2020"
  especificaciones?: { etiqueta: string; valor: string }[]; // ficha técnica
  // La primera es siempre la principal; las demás, las categorías adicionales.
  ubicaciones: Ubicacion[];
}

interface CategoriaFila {
  slug: string;
  nombre: string;
  foto_url: string | null;
  orden: number;
}

export interface DiapositivaCarrusel {
  id: string;
  imagen_url: string;
  titulo: string | null;
  enlace: string | null;
  imagenCompartir?: string; // solo la primera: vista previa al compartir el inicio (se genera al publicar)
}

const IMAGEN_PLACEHOLDER = "/images/placeholder-producto.svg";

async function cargarDatos() {
  const [
    { data: filasCategorias, error: errorCategorias },
    { data: filasProductos, error: errorProductos },
    { data: filasCarrusel, error: errorCarrusel },
    { data: filasSubcategorias },
    { data: filasTipos },
    { data: filasUbicaciones },
  ] = await Promise.all([
    // El sitio público solo muestra categorías/productos activos — algo
    // "inactivado" desde el panel de admin sigue existiendo (no se borra),
    // solo deja de listarse/ser visible para los clientes.
    supabase.from("categorias").select("*").eq("activo", true).order("orden"),
    supabase.from("productos").select("*").eq("activo", true),
    // El carrusel se trae acá (build-time), igual que categorías/productos,
    // en vez de con un fetch del lado del cliente dentro de PromoCarousel:
    // antes el carrusel viajaba vacío en el HTML y recién mostraba una
    // imagen real después de descargar JS (Supabase + framer-motion, ~95KB
    // gzip) y esperar una ida y vuelta de red al montar — la sección más
    // visible de Home se veía en blanco varios cientos de ms/segundos. Con
    // esto el carrusel ya sale con su primera imagen en el HTML inicial. La
    // contrapartida (igual que ya pasa con categorías/productos) es que un
    // cambio del admin necesita un rebuild del sitio para publicarse.
    supabase.from("carousel_slides").select("id, imagen_url, titulo, enlace").eq("activo", true).order("orden"),
    // Solo para respetar el orden del Excel en el menú (subcategorías y
    // tipos). Si la tabla tipos_producto todavía no existe (migración sin
    // correr), el error se ignora y se ordena alfabéticamente.
    supabase.from("subcategorias").select("categoria_slug, nombre, orden").order("orden"),
    supabase.from("tipos_producto").select("categoria_slug, subcategoria, nombre, orden").order("orden"),
    // Categorías adicionales de cada producto. Si la tabla todavía no existe
    // (migración sin correr), el error se ignora y cada producto queda solo
    // en su categoría principal, como antes.
    supabase.from("producto_categorias").select("producto_sku, categoria_slug, subcategoria, tipo, orden").order("orden"),
  ]);

  // No se usa `throw` acá a propósito: si Supabase todavía no tiene las
  // tablas creadas (o hay un problema pasajero de red), el sitio entero
  // se caía con un error 500 en cada página — mucho peor que mostrar un
  // catálogo vacío temporalmente. Se degrada, no se rompe.
  if (errorCategorias) console.error("Error cargando categorías desde Supabase:", errorCategorias.message);
  if (errorProductos) console.error("Error cargando productos desde Supabase:", errorProductos.message);
  if (errorCarrusel) console.error("Error cargando carrusel desde Supabase:", errorCarrusel.message);

  // MODO RESPALDO: si Supabase no responde (pausado, restringido o caído), la
  // web se arma con la copia de la última publicación (/datos/catalogo.json)
  // y las fotos ya publicadas, más los ajustes urgentes de
  // src/data/ajustes-respaldo.ts. Ver src/lib/respaldo.ts.
  if (
    import.meta.env.SSR &&
    (errorCategorias || errorProductos || !filasCategorias?.length || !filasProductos?.length)
  ) {
    const copia = await cargarRespaldo();
    if (copia) return copia;
  }

  // Al PUBLICAR (GitHub Actions) sí se detiene: si Supabase está caído o
  // pausado y tampoco hay copia de respaldo, publicar dejaría la web sin
  // productos. Fallando aquí, la publicación se cancela y sigue en línea la
  // versión anterior.
  if (
    process.env.GITHUB_ACTIONS &&
    (errorCategorias || errorProductos || !filasCategorias?.length || !filasProductos?.length)
  ) {
    throw new Error(
      "Supabase no respondió con categorías y productos: se cancela la publicación para no dejar la web vacía.",
    );
  }

  const categorias = (filasCategorias ?? []) as CategoriaFila[];
  const nombrePorSlug = new Map(categorias.map((c) => [c.slug, c.nombre] as const));

  // Si la categoría de un producto está desactivada (o no existe), el
  // producto tampoco se muestra — evita el caso raro de un producto "suelto"
  // apuntando a una categoría que ya no aparece en ningún lado del sitio.
  // Ubicaciones adicionales por SKU: solo en categorías activas y sin repetir
  // la principal ni otra ya agregada.
  const adicionalesPorSku = new Map<string, Ubicacion[]>();
  for (const u of (filasUbicaciones ?? []) as any[]) {
    const nombre = nombrePorSlug.get(u.categoria_slug);
    const subcategoria = u.subcategoria?.trim();
    if (!nombre || !subcategoria) continue;
    const lista = adicionalesPorSku.get(u.producto_sku) ?? [];
    lista.push({ categoria: nombre, categoriaSlug: u.categoria_slug, subcategoria, tipo: u.tipo?.trim() || undefined });
    adicionalesPorSku.set(u.producto_sku, lista);
  }
  function ubicacionesDe(f: any): Ubicacion[] {
    const principal: Ubicacion = {
      categoria: nombrePorSlug.get(f.categoria_slug) ?? f.categoria_slug,
      categoriaSlug: f.categoria_slug,
      subcategoria: f.subcategoria,
      tipo: f.tipo?.trim() || undefined,
    };
    const todas = [principal];
    for (const u of adicionalesPorSku.get(f.sku) ?? []) {
      if (!todas.some((t) => t.categoriaSlug === u.categoriaSlug && t.subcategoria === u.subcategoria)) todas.push(u);
    }
    return todas;
  }

  const productos: Producto[] = (filasProductos ?? [])
    .filter((f: any) => nombrePorSlug.has(f.categoria_slug))
    .map((f: any) => ({
      sku: f.sku,
      categoria: nombrePorSlug.get(f.categoria_slug) ?? f.categoria_slug,
      categoriaSlug: f.categoria_slug,
      subcategoria: f.subcategoria,
      tipo: f.tipo?.trim() || undefined,
      nombre: f.nombre,
      marca: f.marca,
      // Precio 0 o vacío = "Precio a consultar" (no se muestra S/ 0.00).
      precio: f.precio != null && Number(f.precio) > 0 ? Number(f.precio) : undefined,
      precioAnterior: f.precio_anterior != null ? Number(f.precio_anterior) : undefined,
      imagen: f.imagen ?? IMAGEN_PLACEHOLDER,
      imagenes: f.imagenes ?? undefined,
      video: f.video_url ?? undefined,
      enlaceConoceMas: f.enlace_conoce_mas?.trim() || undefined,
      fichaTecnicaUrl: f.ficha_tecnica_url?.trim() || undefined,
      descripcion: f.descripcion,
      destacado: f.destacado ?? false,
      compatibilidad: f.compatibilidad ?? undefined,
      especificaciones: f.especificaciones ?? undefined,
      ubicaciones: ubicacionesDe(f),
    }));

  const carrusel = (filasCarrusel ?? []) as DiapositivaCarrusel[];

  const ordenSub = new Map(((filasSubcategorias ?? []) as any[]).map((s) => [`${s.categoria_slug}|${s.nombre}`, s.orden as number]));
  const ordenTipo = new Map(((filasTipos ?? []) as any[]).map((t) => [`${t.categoria_slug}|${t.subcategoria}|${t.nombre}`, t.orden as number]));

  // Al construir la web publicada, las fotos subidas desde el panel se copian
  // a sky.com.pe (ver src/lib/imagenes-locales.ts): desde Supabase Google no
  // las muestra en Google Imágenes. En el navegador y en `astro dev` no se hace.
  if (import.meta.env.SSR && import.meta.env.PROD) {
    const { localizar, localizarArchivo, esDeSupabase } = await import("../lib/imagenes-locales");
    await Promise.all([
      ...productos.map(async (p) => {
        const original = p.imagen;
        const [principal, compartir, ...galeria] = await Promise.all([
          localizar(original, { carpeta: "productos", nombre: `${p.nombre} ${p.sku}`, ancho: 1600 }),
          esDeSupabase(original)
            ? localizar(original, { carpeta: "productos", nombre: `${p.nombre} ${p.sku}`, ancho: 1200, formato: "jpg" })
            : Promise.resolve(undefined),
          ...(p.imagenes ?? []).map((url, i) =>
            localizar(url, { carpeta: "productos", nombre: `${p.nombre} ${p.sku} ${i + 2}`, ancho: 1600 }),
          ),
        ]);
        p.imagen = principal;
        p.video = await localizarArchivo(p.video, { carpeta: "videos", nombre: `${p.nombre} ${p.sku}` });
        p.fichaTecnicaUrl = await localizarArchivo(p.fichaTecnicaUrl, { carpeta: "fichas", nombre: `ficha tecnica ${p.nombre} ${p.sku}` });
        if (compartir && compartir !== original) p.imagenCompartir = compartir;
        if (p.imagenes) p.imagenes = galeria;
      }),
      ...categorias.map(async (c) => {
        if (c.foto_url) c.foto_url = await localizar(c.foto_url, { carpeta: "categorias", nombre: c.nombre, ancho: 900 });
      }),
      ...carrusel.map(async (d) => {
        d.imagen_url = await localizar(d.imagen_url, { carpeta: "carrusel", nombre: d.titulo || "promocion", ancho: 2560 });
      }),
    ]);
    if (carrusel[0]) {
      const { crearImagenCompartir } = await import("../lib/imagenes-locales");
      carrusel[0].imagenCompartir = await crearImagenCompartir(carrusel[0].imagen_url, "sky-group-portada");
    }
    const { guardarSeoPaginas } = await import("../lib/seo-paginas");
    await guardarSeoPaginas(productos as any);
    // Copia de los datos para el navegador (buscador de la cabecera, carrito):
    // así no le piden nada a Supabase en cada visita. Ver cargarDatosNavegador().
    const { guardarDatosNavegador } = await import("../lib/imagenes-locales");
    await guardarDatosNavegador({ categorias, productos, carrusel, ordenSub: [...ordenSub], ordenTipo: [...ordenTipo] });
  }

  return { categorias, productos, carrusel, ordenSub, ordenTipo, respaldo: false };
}

async function cargarRespaldo() {
  const { leerRespaldo, traerArchivosPublicados } = await import("../lib/respaldo");
  const d = await leerRespaldo<any>("catalogo");
  if (!d?.productos?.length || !d?.categorias?.length) return null;
  console.warn("[respaldo] Supabase no disponible: se publica con la copia de la última publicación.");
  const { AJUSTES_RESPALDO } = await import("./ajustes-respaldo");
  const productos = (d.productos as (Producto & { ocultar?: boolean })[])
    .map((p) => ({ ...p, ...(AJUSTES_RESPALDO.productos[p.sku] ?? {}) }))
    .filter((p) => !p.ocultar)
    .map(({ ocultar: _o, ...p }) => p as Producto);
  const categorias = d.categorias as CategoriaFila[];
  const carrusel = (d.carrusel ?? []) as DiapositivaCarrusel[];
  await traerArchivosPublicados([
    ...productos.flatMap((p) => [p.imagen, ...(p.imagenes ?? []), p.imagenCompartir, p.video, p.fichaTecnicaUrl]),
    ...categorias.map((c) => c.foto_url),
    ...carrusel.flatMap((s) => [s.imagen_url, s.imagenCompartir]),
  ]);
  const { guardarDatosNavegador } = await import("../lib/imagenes-locales");
  await guardarDatosNavegador({ ...d, productos, respaldo: true });
  const { guardarSeoPaginas } = await import("../lib/seo-paginas");
  await guardarSeoPaginas(productos as any);
  return {
    categorias,
    productos,
    carrusel,
    ordenSub: new Map<string, number>(d.ordenSub ?? []),
    ordenTipo: new Map<string, number>(d.ordenTipo ?? []),
    respaldo: true,
  };
}

// En el navegador (buscador de la cabecera, carrito) los datos salen de
// /datos/catalogo.json, que se genera al publicar con las fotos ya copiadas a
// sky.com.pe. Antes cada visita consultaba Supabase y las miniaturas del
// buscador descargaban las fotos originales (varios MB cada una) desde
// Supabase, lo que agotaba el tráfico del plan gratuito. Si el archivo no
// existe (por ejemplo con `astro dev`), se consulta Supabase como antes.
async function cargarDatosNavegador(): Promise<Awaited<ReturnType<typeof cargarDatos>> | null> {
  if (import.meta.env.SSR) return null;
  try {
    const r = await fetch("/datos/catalogo.json");
    if (!r.ok) return null;
    const d = await r.json();
    return { ...d, ordenSub: new Map(d.ordenSub), ordenTipo: new Map(d.ordenTipo), respaldo: !!d.respaldo };
  } catch {
    return null;
  }
}

const {
  categorias: categoriasCache,
  productos,
  carrusel: carruselSlides,
  ordenSub,
  ordenTipo,
  respaldo,
} = (await cargarDatosNavegador()) ?? (await cargarDatos());

/** true si esta publicación se armó con la copia de respaldo (Supabase no disponible). */
export const modoRespaldo = !!respaldo;

export { productos, carruselSlides };

function ordenar<T>(lista: T[], clave: (x: T) => string, orden: Map<string, number>, nombre: (x: T) => string) {
  return [...lista].sort((a, b) => {
    const oa = orden.get(clave(a)) ?? 999;
    const ob = orden.get(clave(b)) ?? 999;
    return oa !== ob ? oa - ob : nombre(a).localeCompare(nombre(b), "es");
  });
}

export interface SubcategoriaPublica {
  nombre: string;
  tipos: string[];
}

// Solo se listan en el sitio las categorías, subcategorías y tipos que tienen
// productos activos: la estructura completa del Excel (con categorías aún
// vacías como Motos o Camiones) vive en el admin, y cada rama aparece sola
// en la web en cuanto se le carga su primer producto (y se republica).
export function getCategorias() {
  return categoriasCache
    .map((cat) => {
      const suyos = getProductosPorCategoria(cat.slug);
      // Cuenta tanto la ubicación principal como las adicionales en esta categoría.
      const aqui = suyos.flatMap((p) => ubicacionesEnCategoria(p, cat.slug));
      const nombresSub = Array.from(new Set(aqui.map((u) => u.subcategoria)));
      const arbol: SubcategoriaPublica[] = ordenar(nombresSub, (s) => `${cat.slug}|${s}`, ordenSub, (s) => s).map((sub) => ({
        nombre: sub,
        tipos: ordenar(
          Array.from(new Set(aqui.filter((u) => u.subcategoria === sub && u.tipo).map((u) => u.tipo!))),
          (t) => `${cat.slug}|${sub}|${t}`,
          ordenTipo,
          (t) => t,
        ),
      }));
      return {
        categoria: cat.nombre,
        slug: cat.slug,
        cantidad: suyos.length,
        subcategorias: arbol.map((a) => a.nombre),
        arbol,
      };
    })
    .filter((c) => c.cantidad > 0);
}

// Ubicaciones de un producto dentro de una categoría (puede estar en más de
// una subcategoría de la misma categoría).
export function ubicacionesEnCategoria(p: Producto, categoriaSlug: string) {
  return p.ubicaciones.filter((u) => u.categoriaSlug === categoriaSlug);
}

// Productos de una categoría: los que la tienen como principal o como adicional.
export function getProductosPorCategoria(categoriaSlug: string) {
  return productos.filter((p) => p.ubicaciones.some((u) => u.categoriaSlug === categoriaSlug));
}

export function getSlugCategoria(nombreCategoria: string) {
  return categoriasCache.find((c) => c.nombre === nombreCategoria)?.slug ?? slugify(nombreCategoria);
}

export function getProductoPorSku(sku: string) {
  return productos.find((p) => p.sku === sku);
}

export function getDestacados() {
  return productos.filter((p) => p.destacado);
}

// Mientras un producto no tenga foto propia (campo `imagen` vacío desde el
// panel de admin), se muestra la foto de su categoría (la misma que ya usa
// la grilla de Home/mega-menú, un archivo local en public/images/categorias/)
// en vez de pedir una imagen a un servicio externo (LoremFlickr) en cada
// visita — eso agregaba ~900ms reales a cada carga de una ficha de producto
// (medido: 981ms con la imagen externa vs. 71ms con un asset local), y
// afecta hoy al 100% del catálogo porque todavía no hay fotos reales
// subidas. Se pierde la variedad "una foto distinta por SKU", pero se gana
// velocidad real y no depender de un tercero (que además a veces devolvía
// fotos con marcas de agua o gente real, nada ideal para un sitio real).
export function getImagenProducto(p: Producto) {
  if (p.imagen && p.imagen !== IMAGEN_PLACEHOLDER) return p.imagen;
  return getFotoCategoria(p.categoria) ?? IMAGEN_PLACEHOLDER;
}

export function getFotoCategoria(categoria: string): string | null {
  return categoriasCache.find((c) => c.nombre === categoria)?.foto_url ?? null;
}

export function slugify(texto: string) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(new RegExp("[̀-ͯ]", "g"), "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

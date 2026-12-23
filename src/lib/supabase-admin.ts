import { supabase } from "./supabase";

export interface CategoriaAdmin {
  slug: string;
  nombre: string;
  foto_url: string | null;
  orden: number;
  activo: boolean;
}

export interface SubcategoriaAdmin {
  id: string;
  categoria_slug: string;
  nombre: string;
  orden: number;
}

// Tercer nivel del Excel del cliente ("tipo de producto"), dentro de una
// subcategoría. Tabla creada por docs/migracion-categorias-excel.sql.
export interface TipoAdmin {
  id: string;
  categoria_slug: string;
  subcategoria: string;
  nombre: string;
  orden: number;
}

export interface ProductoAdmin {
  sku: string;
  categoria_slug: string;
  subcategoria: string;
  nombre: string;
  marca: string;
  precio: number | null;
  precio_anterior: number | null;
  imagen: string | null;
  imagenes: string[] | null;
  video_url: string | null;
  // Opcional en el tipo: la columna se agrega con docs/migracion-enlace-conoce-mas.sql.
  enlace_conoce_mas?: string | null;
  // Opcionales en el tipo: las columnas se agregan con docs/migracion-categorias-excel.sql.
  tipo?: string | null;
  ficha_tecnica_url?: string | null;
  descripcion: string;
  destacado: boolean;
  activo: boolean;
  compatibilidad: string[] | null;
  especificaciones: { etiqueta: string; valor: string }[] | null;
}

// Categoría adicional de un producto (tabla producto_categorias, creada por
// docs/migracion-multicategoria.sql). La principal sigue en productos.
export interface UbicacionAdmin {
  id?: string;
  producto_sku: string;
  categoria_slug: string;
  subcategoria: string;
  tipo: string | null;
  orden: number;
}

export interface CarouselSlideAdmin {
  id: string;
  imagen_url: string;
  titulo: string | null;
  enlace: string | null;
  orden: number;
  activo: boolean;
}

export interface AdminUsuario {
  id: string;
  email: string;
  creado_en: string;
}

// Verifica sesión + pertenencia a `admins` en un solo lugar, reusado por las
// islas del panel — cada una lo llama al montar para decidir qué mostrar
// (login / sin acceso / formulario real). La seguridad de verdad la hacen
// las políticas RLS de Supabase, esto es solo para la experiencia visual.
//
// Se compara por correo (no por user_id) para poder pre-autorizar a alguien
// como admin ANTES de que haya iniciado sesión alguna vez — ver
// docs/migracion-admins-por-email.sql.
export async function estadoDeAcceso(): Promise<"sin-sesion" | "sin-acceso" | "admin"> {
  const { data: sesion } = await supabase.auth.getSession();
  const usuario = sesion.session?.user;
  if (!usuario?.email) return "sin-sesion";

  const { data } = await supabase
    .from("admins")
    .select("id")
    .ilike("email", usuario.email)
    .maybeSingle();
  return data ? "admin" : "sin-acceso";
}

// Correo de la persona actualmente logueada — lo usa el panel de gestión de
// admins para no dejar que alguien se quite el acceso a sí mismo por error.
export async function correoActual(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.email ?? null;
}

// Fotos: antes de subirlas se achican en el mismo navegador (WebP, lado mayor
// de 1600 px, o 2560 px en el carrusel). Una foto de cámara o de diseño de 5 a
// 10 MB queda en unos 150 a 400 KB sin diferencia visible. Así el plan
// gratuito de Supabase no se llena (1 GB de almacenamiento, 5.5 GB de
// descarga al mes) y la publicación tarda menos. GIF y SVG se suben tal cual.
const TIPOS_FOTO_REDUCIBLE = /^image\/(jpeg|png|webp|bmp|avif|heic|heif)$/i;
const LIMITE_SUPABASE_MB = 50; // tamaño máximo por archivo del plan gratuito

async function reducirFoto(archivo: File, ladoMayor: number): Promise<File> {
  if (!TIPOS_FOTO_REDUCIBLE.test(archivo.type)) return archivo;
  try {
    const bitmap = await createImageBitmap(archivo, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const escala = Math.min(1, ladoMayor / Math.max(bitmap.width, bitmap.height));
    const ancho = Math.round(bitmap.width * escala);
    const alto = Math.round(bitmap.height * escala);
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) return archivo;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, ancho, alto);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/webp", 0.82));
    // Si el navegador no sabe hacer WebP, o no se ganó nada, se sube la original.
    if (!blob || blob.type !== "image/webp" || blob.size >= archivo.size) return archivo;
    const nombre = archivo.name.replace(/\.[^.]+$/, "") + ".webp";
    return new File([blob], nombre, { type: "image/webp" });
  } catch {
    return archivo;
  }
}

// Sube un archivo al bucket público "imagenes" y devuelve su URL pública.
// `carpeta` agrupa por tipo (categorias/productos/carrusel) dentro del mismo
// bucket, para no mezclar todo suelto en la raíz.
export async function subirImagen(archivoOriginal: File, carpeta: string): Promise<string> {
  const archivo = await reducirFoto(archivoOriginal, carpeta === "carrusel" ? 2560 : 1600);
  if (archivo.size > LIMITE_SUPABASE_MB * 1024 * 1024) {
    throw new Error(
      `El archivo "${archivoOriginal.name}" pesa ${(archivo.size / 1024 / 1024).toFixed(0)} MB y el máximo es ${LIMITE_SUPABASE_MB} MB. ` +
        (archivo.type.startsWith("video/")
          ? "Reduce el video antes de subirlo (por ejemplo, exportándolo en 720p) o súbelo a YouTube/TikTok y usa el botón \"¡Conoce más!\"."
          : "Reduce el archivo antes de subirlo."),
    );
  }
  const ext = archivo.name.split(".").pop();
  const ruta = `${carpeta}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("imagenes")
    // Un año en caché: cada archivo tiene nombre único y nunca cambia.
    .upload(ruta, archivo, { contentType: archivo.type || undefined, cacheControl: "31536000" });
  if (error) throw error;
  const { data } = supabase.storage.from("imagenes").getPublicUrl(ruta);
  return data.publicUrl;
}

export const categoriasAdmin = {
  async listar(): Promise<CategoriaAdmin[]> {
    const { data, error } = await supabase.from("categorias").select("*").order("orden");
    if (error) throw error;
    return data;
  },
  async crear(categoria: CategoriaAdmin) {
    const { error } = await supabase.from("categorias").insert(categoria);
    if (error) throw error;
  },
  async actualizar(slug: string, cambios: Partial<CategoriaAdmin>) {
    const { error } = await supabase.from("categorias").update(cambios).eq("slug", slug);
    if (error) throw error;
  },
  async borrar(slug: string) {
    const { error } = await supabase.from("categorias").delete().eq("slug", slug);
    if (error) throw error;
  },
};

export const subcategoriasAdmin = {
  async listar(): Promise<SubcategoriaAdmin[]> {
    const { data, error } = await supabase.from("subcategorias").select("*").order("orden");
    if (error) throw error;
    return data;
  },
  async crear(subcategoria: Omit<SubcategoriaAdmin, "id">) {
    const { error } = await supabase.from("subcategorias").insert(subcategoria);
    if (error) throw error;
  },
  async renombrar(id: string, nombre: string) {
    const { error } = await supabase.from("subcategorias").update({ nombre }).eq("id", id);
    if (error) throw error;
  },
  async borrar(id: string) {
    const { error } = await supabase.from("subcategorias").delete().eq("id", id);
    if (error) throw error;
  },
  // Subcategoría compartida: el mismo nombre en varias categorías.
  async renombrarEnCategorias(categorias: string[], anterior: string, nueva: string) {
    const { error } = await supabase.from("subcategorias").update({ nombre: nueva }).in("categoria_slug", categorias).eq("nombre", anterior);
    if (error) throw error;
  },
};

export const tiposAdmin = {
  // Si la migración todavía no se corrió, la tabla no existe: se devuelve
  // una lista vacía para que el panel siga funcionando como antes.
  async listar(): Promise<TipoAdmin[]> {
    const { data, error } = await supabase.from("tipos_producto").select("*").order("orden");
    if (error) return [];
    return data;
  },
  async crear(tipo: Omit<TipoAdmin, "id">) {
    const { error } = await supabase.from("tipos_producto").insert(tipo);
    if (error) throw error;
  },
  async borrar(id: string) {
    const { error } = await supabase.from("tipos_producto").delete().eq("id", id);
    if (error) throw error;
  },
  // Al renombrar o borrar una subcategoría, sus tipos la siguen.
  // No cortan la operación principal (renombrar/borrar la subcategoría) si
  // la tabla todavía no existe: solo se avisa en la consola.
  async renombrarSubcategoria(categoria_slug: string, anterior: string, nueva: string) {
    const { error } = await supabase.from("tipos_producto").update({ subcategoria: nueva }).eq("categoria_slug", categoria_slug).eq("subcategoria", anterior);
    if (error) console.warn("tipos_producto: no se pudo actualizar la subcategoría", error.message);
  },
  async borrarDeSubcategoria(categoria_slug: string, subcategoria: string) {
    const { error } = await supabase.from("tipos_producto").delete().eq("categoria_slug", categoria_slug).eq("subcategoria", subcategoria);
    if (error) console.warn("tipos_producto: no se pudieron borrar los tipos", error.message);
  },
};

// Categorías adicionales de los productos. Si la migración todavía no se
// corrió, `listar` devuelve null y el panel oculta esa sección: todo lo demás
// sigue funcionando como antes.
export const ubicacionesAdmin = {
  async listar(): Promise<UbicacionAdmin[] | null> {
    const { data, error } = await supabase.from("producto_categorias").select("*").order("orden");
    if (error) return null;
    return data;
  },
  // Deja las categorías adicionales de un producto como `deseadas`, tocando
  // solo lo que cambió (nunca borra todo para volver a crearlo: si algo
  // falla a mitad, no se pierden las que ya estaban).
  async sincronizar(sku: string, actuales: UbicacionAdmin[], deseadas: Omit<UbicacionAdmin, "id" | "producto_sku" | "orden">[]) {
    const clave = (u: { categoria_slug: string; subcategoria: string }) => `${u.categoria_slug}|${u.subcategoria}`;
    const quedan = new Map(deseadas.map((d, i) => [clave(d), { ...d, orden: i }]));
    const sobran = actuales.filter((a) => !quedan.has(clave(a)));
    if (sobran.length > 0) {
      const { error } = await supabase.from("producto_categorias").delete().in("id", sobran.map((a) => a.id!));
      if (error) throw error;
    }
    for (const a of actuales) {
      const d = quedan.get(clave(a));
      if (d && (d.tipo !== a.tipo || d.orden !== a.orden)) {
        const { error } = await supabase.from("producto_categorias").update({ tipo: d.tipo, orden: d.orden }).eq("id", a.id!);
        if (error) throw error;
      }
    }
    const nuevas = [...quedan.values()].filter((d) => !actuales.some((a) => clave(a) === clave(d)));
    if (nuevas.length > 0) {
      const { error } = await supabase.from("producto_categorias").insert(nuevas.map((d) => ({ ...d, producto_sku: sku })));
      if (error) throw error;
    }
  },
  // Al renombrar una subcategoría, las ubicaciones que la usan la siguen.
  async renombrarSubcategoria(categorias: string[], anterior: string, nueva: string) {
    const { error } = await supabase.from("producto_categorias").update({ subcategoria: nueva }).in("categoria_slug", categorias).eq("subcategoria", anterior);
    if (error) console.warn("producto_categorias: no se pudo actualizar la subcategoría", error.message);
  },
};

export const productosAdmin = {
  async listar(): Promise<ProductoAdmin[]> {
    const { data, error } = await supabase.from("productos").select("*").order("creado_en", { ascending: false });
    if (error) throw error;
    return data;
  },
  async crear(producto: ProductoAdmin) {
    const { error } = await supabase.from("productos").insert(producto);
    if (error) throw error;
  },
  async actualizar(sku: string, cambios: Partial<ProductoAdmin>) {
    const { error } = await supabase.from("productos").update(cambios).eq("sku", sku);
    if (error) throw error;
  },
  async borrar(sku: string) {
    const { error } = await supabase.from("productos").delete().eq("sku", sku);
    if (error) throw error;
  },
};

export const carruselAdmin = {
  async listar(): Promise<CarouselSlideAdmin[]> {
    const { data, error } = await supabase.from("carousel_slides").select("*").order("orden");
    if (error) throw error;
    return data;
  },
  async crear(slide: Omit<CarouselSlideAdmin, "id">) {
    const { error } = await supabase.from("carousel_slides").insert(slide);
    if (error) throw error;
  },
  async actualizar(id: string, cambios: Partial<CarouselSlideAdmin>) {
    const { error } = await supabase.from("carousel_slides").update(cambios).eq("id", id);
    if (error) throw error;
  },
  async borrar(id: string) {
    const { error } = await supabase.from("carousel_slides").delete().eq("id", id);
    if (error) throw error;
  },
};

export interface CatalogoAdmin {
  id: string;
  nombre: string;
  descripcion: string;
  archivo_url: string;
  portada_url: string | null;
  orden: number;
}

export const catalogosAdmin = {
  async listar(): Promise<CatalogoAdmin[]> {
    const { data, error } = await supabase.from("catalogos").select("*").order("orden");
    if (error) throw error;
    return data;
  },
  async crear(catalogo: Omit<CatalogoAdmin, "id">) {
    const { error } = await supabase.from("catalogos").insert(catalogo);
    if (error) throw error;
  },
  async actualizar(id: string, cambios: Partial<CatalogoAdmin>) {
    const { error } = await supabase.from("catalogos").update(cambios).eq("id", id);
    if (error) throw error;
  },
  async borrar(id: string) {
    const { error } = await supabase.from("catalogos").delete().eq("id", id);
    if (error) throw error;
  },
};

export interface ConfiguracionSitio {
  id: number;
  telefono: string | null;
  correo: string | null;
  direccion: string | null;
  horario: string | null;
  whatsapp_numero: string | null;
  facebook: string | null;
  instagram: string | null;
  tiktok: string | null;
  youtube: string | null;
  logo_url: string | null;
  foto_fachada_url: string | null;
  mision: string | null;
  vision: string | null;
  historia: string | null;
  valores: { titulo: string; desc: string; imagen?: string | null }[] | null;
  medios_pago: string[] | null;
  atencion_mayorista_texto: string | null;
  atencion_tienda_youtube: string | null;
  atencion_mayorista_youtube: string | null;
}

export const configuracionAdmin = {
  async obtener(): Promise<ConfiguracionSitio | null> {
    const { data, error } = await supabase.from("configuracion_sitio").select("*").eq("id", 1).maybeSingle();
    if (error) throw error;
    return data;
  },
  async actualizar(cambios: Partial<ConfiguracionSitio>) {
    const { error } = await supabase.from("configuracion_sitio").update(cambios).eq("id", 1);
    if (error) throw error;
  },
};

export const adminsGestion = {
  async listar(): Promise<AdminUsuario[]> {
    const { data, error } = await supabase.from("admins").select("*").order("creado_en");
    if (error) throw error;
    return data;
  },
  // Agrega un correo a la lista de admins — no hace falta que esa persona
  // ya haya iniciado sesión antes: en cuanto entre con Google usando este
  // mismo correo, va a tener acceso automáticamente.
  async agregar(email: string) {
    const { error } = await supabase.from("admins").insert({ email: email.trim().toLowerCase() });
    if (error) throw error;
  },
  async quitar(id: string) {
    const { error } = await supabase.from("admins").delete().eq("id", id);
    if (error) throw error;
  },
};

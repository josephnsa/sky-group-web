// Pedido del cliente (video de observaciones "Productos y marcas"): dentro de
// cada producto se muestra "Marca: SKY", y si el producto no tiene marca real
// se muestra "Marca: S/M" (sin marca), nunca "Genérico" ni "Sin marca".
const VALORES_SIN_MARCA = new Set(["", "s/m", "sm", "sin marca", "generico", "genérico", "generica", "genérica", "n/a", "-"]);

export function esSinMarca(marca: string | null | undefined): boolean {
  return VALORES_SIN_MARCA.has((marca ?? "").trim().toLowerCase());
}

export function marcaVisible(marca: string | null | undefined): string {
  return esSinMarca(marca) ? "S/M" : marca!.trim();
}

// Texto alternativo de la foto de un producto: nombre, marca (si no está ya en
// el nombre) y tipo de producto. Es lo que Google Imágenes lee para saber qué
// muestra la foto.
export function textoAltProducto(p: { nombre: string; marca: string; subcategoria?: string }): string {
  const nombre = p.nombre.trim();
  const marca = esSinMarca(p.marca) ? "" : p.marca.trim();
  const conMarca = marca && !nombre.toLowerCase().includes(marca.toLowerCase()) ? `${nombre} – ${marca}` : nombre;
  return p.subcategoria ? `${conMarca} – ${p.subcategoria}` : conMarca;
}

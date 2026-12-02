// Datos del negocio. Los campos marcados "TODO PENDIENTE" todavía faltan por
// confirmar — son obligatorios para el checkout de WhatsApp y para que el
// Libro de Reclamaciones Virtual cumpla con la norma de Indecopi.

export const SITE = {
  nombre: "SKY Group",
  // Redactado a partir de la presentación oficial: SKY Group distribuye
  // accesorios y equipamiento para vehículos (no repuestos mecánicos como
  // filtros/frenos, que era la categoría genérica que se había asumido
  // antes de tener esta información real).
  descripcion:
    "Líderes en innovación, importación y comercialización de accesorios y equipamiento vehicular.",
  url: "https://www.sky.com.pe",
};

export const NEGOCIO = {
  razonSocial: "SKY GROUP SAC",
  ruc: "20600872606",
  direccion: "Av. México #1028, La Victoria, Lima, Perú",
  // Confirmado en "PRESENTACION SKY GROUP 2026.pptx" (diapositiva 17)
  mapsUrl: "https://share.google/GidL8kB6py4NJiXB9",
  telefono: "+51 950 486 811",
  correo: "administracion@sky.com.pe",
  // Número de WhatsApp para el checkout, formato internacional sin "+" ni espacios
  // (ej. 51987654321). Se usa para construir el enlace wa.me
  whatsappNumero: "51950486811",
};


// URLs confirmadas tal cual en "PRESENTACION SKY GROUP 2026.pptx" (diapositiva 9).
// No se incluyó YouTube en la presentación oficial, así que se deja vacío en vez
// de inferirlo (Footer.astro ya omite cualquier red con URL vacía).
export const REDES_SOCIALES = {
  facebook: "https://www.facebook.com/SKYGROUPSAC",
  instagram: "https://www.instagram.com/skygroupsac/",
  tiktok: "https://www.tiktok.com/@skygroupsac",
  youtube: "", // TODO PENDIENTE: no confirmado en la presentación oficial
};

export const MEDIOS_DE_PAGO = [
  "Yape",
  "Plin",
  "Transferencia bancaria",
]; // TODO: ajustar según lo que realmente acepte el negocio

export const SUCURSALES = [
  {
    nombre: "Tienda Principal",
    direccion: "Av. México #1028, La Victoria, Lima",
    // Confirmado en la presentación oficial (diapositiva 17)
    horario: "Lunes a viernes 9:00am - 6:00pm, sábados 9:00am - 5:00pm",
    telefono: NEGOCIO.telefono,
  },
]; // TODO: agregar más sucursales si aplica

// Marcas / líneas de producto que Sky Group distribuye (logos en
// public/images/brand/marcas/). Descripciones tal cual la presentación
// oficial (diapositiva 8). Se muestran en Nosotros y en Inicio.
export const MARCAS = [
  // Marca propia: "MARCA SKY - mayoría de productos de accesorios para vehículos" (presentación 2026, diapositiva 8).
  {
    nombre: "SKY",
    logo: "/images/brand/marcas/sky.png",
    desc: "Accesorios para vehículos de marca propia",
    // En Inicio y Nosotros la tarjeta de SKY muestra sus dos líneas.
    lineas: [
      { nombre: "SKY ACCESSORIES", logo: "/images/brand/marcas/sky-accessories.png", desc: "Cobertores, plumillas, cubre volantes, medidor de aire y mucho más" },
      { nombre: "SKY EQUIPMENT", logo: "/images/brand/marcas/sky-equipment.png", desc: "Estribos laterales, antivuelcos, defensas, molduras de capot y mucho más" },
    ],
  },
  { nombre: "TACPRO", logo: "/images/brand/marcas/tacpro.png", desc: "Focos y faros LED de alta gama" },
  { nombre: "SKYLINE", logo: "/images/brand/marcas/skyline.png", desc: "Barras transversales, parrillas, porta equipajes, canopys y tapas de tolva" },
  { nombre: "SPORTS", logo: "/images/brand/marcas/sports.png", desc: "Accesorios tuning" },
  { nombre: "SK-PRO ROADSAFE", logo: "/images/brand/marcas/roadsafe.png", desc: "Cinturón de seguridad y cintas reflectivas" },
  // Logo en "PAG WEB SKY/LOGOS/LOGOS BLOX"; listada entre las marcas con garantía extendida (GARANTIAS - INFO OK.docx).
  { nombre: "BLOX", logo: "/images/brand/marcas/blox.png", desc: "Tuercas para aro y tapas de pitón" },
]; // TODO: agregar más marcas si el negocio trabaja otras

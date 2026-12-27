// @ts-check
import { defineConfig } from 'astro/config';

import preact from '@astrojs/preact';
import tailwindcss from '@tailwindcss/vite';
import AstroPWA from '@vite-pwa/astro';

import sitemap from '@astrojs/sitemap';
import { cp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Copia a la web publicada (/img/...) las fotos del panel que src/lib/imagenes-locales.ts
// descargó y convirtió durante el build: así Google Imágenes sí puede mostrarlas.
const CARPETA_IMAGENES = path.join(process.cwd(), 'node_modules', '.cache', 'sky-imagenes');
// Fechas de cambio y fotos de cada producto, calculadas al construir por
// src/lib/seo-paginas.ts: se agregan al mapa del sitio y se publican en
// /seo-paginas.json (de ahí sale la lista que se envía a Bing).
const ARCHIVO_SEO = path.join(process.cwd(), 'node_modules', '.cache', 'sky-seo', 'seo-paginas.json');
// Datos del catálogo para el navegador (buscador y carrito), sin consultar Supabase.
const CARPETA_DATOS = path.join(process.cwd(), 'node_modules', '.cache', 'sky-datos');
/** @type {Record<string, { fecha: string; img: string[]; titulo: string }> | undefined} */
let seoPaginas;
/** @param {string} url */
function datosSeo(url) {
  if (seoPaginas === undefined) {
    try {
      seoPaginas = JSON.parse(readFileSync(ARCHIVO_SEO, 'utf8')).paginas ?? {};
    } catch {
      seoPaginas = {};
    }
  }
  return seoPaginas?.[decodeURI(url)];
}

/** @type {import('astro').AstroIntegration} */
const imagenesLocales = {
  name: 'sky-imagenes-locales',
  hooks: {
    'astro:build:start': async () => {
      await rm(CARPETA_IMAGENES, { recursive: true, force: true });
      await rm(ARCHIVO_SEO, { force: true });
      await rm(CARPETA_DATOS, { recursive: true, force: true });
    },
    'astro:build:done': async ({ dir }) => {
      if (existsSync(CARPETA_IMAGENES)) await cp(CARPETA_IMAGENES, path.join(fileURLToPath(dir), 'img'), { recursive: true });
      if (existsSync(ARCHIVO_SEO)) await cp(ARCHIVO_SEO, path.join(fileURLToPath(dir), 'seo-paginas.json'));
      if (existsSync(CARPETA_DATOS)) await cp(CARPETA_DATOS, path.join(fileURLToPath(dir), 'datos'), { recursive: true });
    },
  },
};

// https://astro.build/config
export default defineConfig({
  site: 'https://www.sky.com.pe',
  integrations: [
    preact(),
    imagenesLocales,
    sitemap({
      // Las URLs de categorías anteriores solo redirigen a la nueva
      // (src/data/redirecciones-categorias.ts): no se indexan.
      filter: (page) =>
        !/\/catalogo\/(4x4-off-road|electronica-y-tecnologia-vehicular|auxilio-vehicular|remolque|seguros|molduras-y-protectores|mantenimiento-y-herramientas|accesorios-tuning-y-decoracion|para-trabajo-y-negocio)\/?$/.test(page) &&
        !/\/admin(\/|$)/.test(page),
      serialize(item) {
        const d = datosSeo(item.url);
        if (!d) return item;
        return {
          ...item,
          lastmod: d.fecha,
          img: d.img.map((/** @type {string} */ url) => ({ url, title: d.titulo, caption: d.titulo })),
        };
      },
    }),
    AstroPWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-512.png', 'icons/apple-touch-icon.png'],
      devOptions: {
        // Permite probar el manifest/service worker con `npm run dev`,
        // sin depender de un build completo cada vez.
        enabled: true,
        type: 'module',
      },
      manifest: {
        name: 'SKY Group',
        short_name: 'SKY Group',
        description: 'Accesorios y equipamiento para tu vehículo. Cotiza y compra por WhatsApp.',
        theme_color: '#00afef',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Las páginas HTML NO se guardan por adelantado: si se guardaban, después
        // de cada publicación el navegador seguía mostrando la versión vieja
        // (incluido el panel de administración). Ahora las páginas se piden
        // primero a internet (ver runtimeCaching) y la copia solo se usa sin conexión.
        globPatterns: ['**/*.{js,css,svg,png,jpg,jpeg,webp,woff2}'],
        // Las fotos de productos no se descargan por adelantado: se guardan al verlas.
        globIgnores: ['img/**'],
        navigateFallback: null,
        // Sin esto, un service worker nuevo se queda "esperando" hasta que
        // se cierren TODAS las pestañas de la versión vieja antes de
        // activarse — con una pestaña abierta durante horas mientras se
        // publican cambios (como pasó en esta sesión), el usuario queda
        // atascado viendo contenido viejo indefinidamente pese al
        // `registerType: 'autoUpdate'`. skipWaiting + clientsClaim hacen que
        // el nuevo service worker tome control de inmediato.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // El panel siempre desde internet: nunca una versión guardada.
            urlPattern: ({ url, request }) => request.mode === 'navigate' && url.pathname.startsWith('/admin'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'paginas',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 7 },
            },
          },
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'imagenes-productos',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
    }),
  ],

  vite: {
    plugins: [tailwindcss()],
  },
});

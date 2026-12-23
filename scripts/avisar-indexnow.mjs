// Avisa a Bing (y a los demás buscadores que usan IndexNow: Yandex, Seznam,
// Naver; Bing comparte con Yahoo y DuckDuckGo) qué páginas cambiaron en la
// última publicación. Se ejecuta en GitHub Actions después de publicar.
// La lista sale de /seo-paginas.json (ver src/lib/seo-paginas.ts).
// La clave de IndexNow no es secreta: es el archivo público /c2dad0be7af0b494809b43e4e4bb8440.txt
// que demuestra que el sitio es nuestro. Google no usa IndexNow.
const SITIO = "https://www.sky.com.pe";
const CLAVE = "c2dad0be7af0b494809b43e4e4bb8440";

const r = await fetch(`${SITIO}/seo-paginas.json?t=${Date.now()}`);
if (!r.ok) {
  console.log(`No se pudo leer seo-paginas.json (HTTP ${r.status}); no se avisa a Bing.`);
  process.exit(0);
}
const { cambiadas = [] } = await r.json();
if (!cambiadas.length) {
  console.log("Ninguna página cambió: no hace falta avisar a Bing.");
  process.exit(0);
}
const respuesta = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: "www.sky.com.pe", key: CLAVE, keyLocation: `${SITIO}/${CLAVE}.txt`, urlList: cambiadas }),
});
console.log(`IndexNow: ${cambiadas.length} páginas enviadas, respuesta HTTP ${respuesta.status}.`);
// Un aviso fallido no debe marcar la publicación como fallida.

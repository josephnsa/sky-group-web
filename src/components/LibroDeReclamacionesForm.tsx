import { useEffect, useState } from "preact/hooks";
import {
  enviarReclamo,
  generarCodigo,
  guardarPendiente,
  hojaDeReclamacion,
  reintentarPendientes,
  type DatosReclamo,
} from "../lib/reclamos";
import { NEGOCIO } from "../consts";

type Estado = "idle" | "enviando" | "ok" | "respaldo";

export default function LibroDeReclamacionesForm() {
  const [estado, setEstado] = useState<Estado>("idle");
  const [codigoReclamo, setCodigoReclamo] = useState<string | null>(null);
  const [hoja, setHoja] = useState("");

  // Reclamos que no se pudieron registrar antes (base de datos no disponible).
  useEffect(() => {
    reintentarPendientes();
  }, []);

  // Al terminar, se muestra el resultado (con el código) arriba de la pantalla.
  useEffect(() => {
    if (estado === "ok" || estado === "respaldo")
      document.getElementById("resultado-reclamo")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [estado]);

  async function handleSubmit(e: Event) {
    e.preventDefault();

    const form = e.target as HTMLFormElement;
    const datos = Object.fromEntries(new FormData(form).entries()) as unknown as DatosReclamo;

    setEstado("enviando");
    const codigo = generarCodigo();
    setCodigoReclamo(codigo);
    try {
      await enviarReclamo(datos, codigo);
      setEstado("ok");
      form.reset();
    } catch {
      // La base de datos no respondió: el reclamo igual queda registrado con
      // su código, el cliente recibe su hoja y la envía por correo/WhatsApp.
      guardarPendiente(datos, codigo);
      setHoja(hojaDeReclamacion(datos, codigo));
      setEstado("respaldo");
      form.reset();
    }
  }

  if (estado === "respaldo") {
    const asunto = encodeURIComponent(`Libro de Reclamaciones – ${codigoReclamo}`);
    const cuerpo = encodeURIComponent(hoja);
    const descarga = `data:text/plain;charset=utf-8,${encodeURIComponent(hoja)}`;
    return (
      <div id="resultado-reclamo" class="scroll-mt-24 space-y-4 rounded-lg border border-amber-300 bg-amber-50 p-6 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
        <p class="font-semibold">Tu reclamo quedó registrado con el código {codigoReclamo}.</p>
        <p class="text-sm">
          Para completar el envío, mándanos tu hoja de reclamación por correo o WhatsApp con uno de estos botones, y
          guarda una copia. Nos pondremos en contacto contigo dentro del plazo establecido por ley.
        </p>
        <div class="flex flex-wrap gap-2">
          <a
            href={`mailto:${NEGOCIO.correo}?subject=${asunto}&body=${cuerpo}`}
            class="rounded-md bg-brand-blue px-4 py-2 text-sm font-semibold text-white hover:bg-brand-blue-dark"
          >
            Enviar por correo
          </a>
          <a
            href={`https://wa.me/${NEGOCIO.whatsappNumero}?text=${cuerpo}`}
            target="_blank"
            rel="noopener"
            class="rounded-md bg-brand-green-dark px-4 py-2 text-sm font-semibold text-white hover:bg-brand-green"
          >
            Enviar por WhatsApp
          </a>
          <a
            href={descarga}
            download={`hoja-de-reclamacion-${codigoReclamo}.txt`}
            class="rounded-md border border-amber-400 px-4 py-2 text-sm font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40"
          >
            Descargar copia
          </a>
        </div>
        <pre class="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-white/70 p-3 text-xs text-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">{hoja}</pre>
      </div>
    );
  }

  if (estado === "ok") {
    return (
      <div id="resultado-reclamo" class="scroll-mt-24 rounded-lg border border-green-300 bg-green-50 p-6 text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-200">
        <p class="font-semibold">Tu reclamo fue registrado correctamente.</p>
        <p class="mt-1 text-sm">
          Código de reclamo: <strong>{codigoReclamo}</strong>
        </p>
        <p class="mt-1 text-sm">
          Nos pondremos en contacto contigo dentro del plazo establecido por ley.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} class="space-y-6">
      <fieldset class="space-y-3">
        <legend class="font-semibold text-neutral-900 dark:text-white">Tipo</legend>
        <div class="flex gap-6">
          <label class="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300">
            <input type="radio" name="tipo" value="reclamo" required /> Reclamo
          </label>
          <label class="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300">
            <input type="radio" name="tipo" value="queja" /> Queja
          </label>
        </div>
      </fieldset>

      <fieldset class="grid gap-4 sm:grid-cols-2">
        <legend class="col-span-2 font-semibold text-neutral-900 dark:text-white">
          Datos del consumidor
        </legend>
        <Campo label="Nombre completo" name="nombre" required />
        <Campo label="DNI / Carné de extranjería" name="documento" required />
        <Campo label="Domicilio" name="domicilio" required class="sm:col-span-2" />
        <Campo label="Teléfono" name="telefono" type="tel" required />
        <Campo label="Correo electrónico" name="correo" type="email" required />
        <Campo
          label="Si eres menor de edad: nombre y DNI del padre/madre/apoderado"
          name="apoderado"
          class="sm:col-span-2"
        />
      </fieldset>

      <fieldset class="grid gap-4 sm:grid-cols-2">
        <legend class="col-span-2 font-semibold text-neutral-900 dark:text-white">
          Datos del bien contratado
        </legend>
        <div class="sm:col-span-2">
          <label class="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Tipo de bien
          </label>
          <select
            name="tipoBien"
            required
            class="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          >
            <option value="producto">Producto</option>
            <option value="servicio">Servicio</option>
          </select>
        </div>
        <Campo
          label="Descripción del producto/pedido"
          name="descripcionBien"
          class="sm:col-span-2"
          required
        />
        <Campo label="Monto reclamado (S/, opcional)" name="monto" type="number" />
      </fieldset>

      <fieldset class="space-y-4">
        <legend class="font-semibold text-neutral-900 dark:text-white">
          Detalle del reclamo o queja
        </legend>
        <div>
          <label class="block text-sm font-medium text-neutral-700 dark:text-neutral-300">Detalle</label>
          <textarea
            name="detalle"
            required
            rows={4}
            class="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
        </div>
        <div>
          <label class="block text-sm font-medium text-neutral-700 dark:text-neutral-300">
            Pedido del consumidor
          </label>
          <textarea
            name="pedido"
            required
            rows={3}
            class="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={estado === "enviando"}
        class="rounded-md bg-brand-blue px-6 py-3 text-sm font-semibold text-white hover:bg-brand-blue-dark disabled:cursor-not-allowed disabled:opacity-50"
      >
        {estado === "enviando" ? "Enviando..." : "Enviar reclamo"}
      </button>
    </form>
  );
}

interface CampoProps {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  class?: string;
}

function Campo({ label, name, type = "text", required, class: className }: CampoProps) {
  return (
    <div class={className}>
      <label class="block text-sm font-medium text-neutral-700 dark:text-neutral-300" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        class="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
      />
    </div>
  );
}

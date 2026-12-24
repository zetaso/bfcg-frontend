import { useEffect, useRef, useState, type ChangeEvent, type FormEvent} from "react";
import { data, Link, redirect, useBlocker, useFetcher } from "react-router";
import type { Route } from "./+types/ServiceEdit";
import { Button, ConfirmButton, Field, Notice, Panel, inputClass } from "../../components/admin/ui";
import type { Highlight, Service } from "./Services";
import { requireAdmin } from "~/lib/.server/admin";
import { assertSameOrigin } from "~/lib/.server/security";
import {
  createHighlight,
  createService,
  deleteHighlight,
  getServiceById,
  updateHighlight,
  updateService,
  type HighlightInput,
  type ServiceInput,
} from "~/lib/.server/adminQueries";
import { slugify } from "~/lib/slugify";
import { resizeImage } from "~/lib/resizeImage";
import type { action as uploadAction } from "./Upload";

// FORM VALUES
// What the inputs hold: plain strings ("" for empty), unlike the database, which has nulls.

type ServiceValues = {
  slug: string;
  title: string;
  short_description: string;
  full_description: string;
  price_text: string;
  duration_text: string;
  image_url: string;
  is_active: boolean;
};

type HighlightValues = { item_type: Highlight["item_type"]; title: string; content: string };

const toServiceValues = (s: Service | null): ServiceValues => ({
  slug: s?.slug ?? "",
  title: s?.title ?? "",
  short_description: s?.short_description ?? "",
  full_description: s?.full_description ?? "",
  price_text: s?.price_text ?? "",
  duration_text: s?.duration_text ?? "",
  image_url: s?.image_url ?? "",
  is_active: s?.is_active ?? true,
});

const toHighlightValues = (h?: Highlight): HighlightValues => ({
  item_type: h?.item_type ?? "benefit",
  title: h?.title ?? "",
  content: h?.content ?? "",
});

const HIGHLIGHT_TYPES: { value: Highlight["item_type"]; label: string }[] = [
  { value: "benefit", label: "Beneficio" },
  { value: "step", label: "Paso del proceso" },
  { value: "faq", label: "Pregunta frecuente" },
];

/** True when any field differs. Works for both kinds of values (all strings/booleans). */
const differs = <T extends object>(a: T, b: T) => (Object.keys(a) as (keyof T)[]).some((k) => a[k] !== b[k]);

// LOADER

/** /admin/servicios/new → empty form; /admin/servicios/<id> → that service with its highlights. */
export async function loader({ request, params }: Route.LoaderArgs) {
  const admin = await requireAdmin(request);
  if (params.id === "new") return data({ service: null }, { headers: admin.headers });

  const service = await getServiceById(admin.db, params.id);
  if (!service) throw data(null, { status: 404 });
  return data({ service }, { headers: admin.headers });
}

// ACTION

// One action, four kinds of write. The service form sends "save"; each highlight card sends the other three.
type ServiceEditRequest =
  | { intent: "save"; values: ServiceValues }
  | { intent: "createHighlight"; values: HighlightValues }
  | { intent: "updateHighlight"; id: string; values: HighlightValues }
  | { intent: "deleteHighlight"; id: string };

/** Checks the service form and turns it into a database row; a string means an error message. */
function cleanService(v: ServiceValues): ServiceInput | string {
  const title = v?.title?.trim();
  const short_description = v?.short_description?.trim();
  if (!title) return "El título es obligatorio.";
  if (!short_description) return "La descripción corta es obligatoria.";

  const slug = slugify(v.slug?.trim() || title); // empty address → generated from the title
  if (!slug) return "La dirección no es válida. Usa letras y números.";

  const optional = (s: string | undefined) => s?.trim() || null; // "" → null
  return {
    title,
    short_description,
    slug,
    full_description: optional(v.full_description),
    price_text: optional(v.price_text),
    duration_text: optional(v.duration_text),
    image_url: optional(v.image_url),
    is_active: v.is_active === true,
  };
}

function cleanHighlight(v: HighlightValues): HighlightInput | string {
  if (!HIGHLIGHT_TYPES.some((t) => t.value === v?.item_type)) return "Tipo inválido.";
  const content = v.content?.trim();
  if (!content) return "El contenido es obligatorio.";
  return { item_type: v.item_type, title: v.title?.trim() || null, content };
}

/** Postgres "unique_violation": another service already has this slug. */
const isDuplicate = (err: unknown) => (err as { code?: string } | null)?.code === "23505";

export async function action({ request, params }: Route.ActionArgs) {
  assertSameOrigin(request);
  const admin = await requireAdmin(request); // outside the try: its redirect must not be caught

  const body = (await request.json()) as ServiceEditRequest;
  const fail = (error: string, status = 400) => data({ error }, { status, headers: admin.headers });
  const serviceId = params.id; // "new" or the service's id, from the URL

  try {
    switch (body.intent) {
      case "save": {
        const row = cleanService(body.values);
        if (typeof row === "string") return fail(row);
        if (serviceId === "new") {
          const id = await createService(admin.db, row);
          // go to the new service's own page, where highlights can be added
          return redirect(`/admin/servicios/${id}`, { headers: admin.headers });
        }
        if (!(await updateService(admin.db, serviceId, row))) return fail("Servicio no encontrado.", 404);
        break;
      }

      case "createHighlight": {
        if (serviceId === "new") return fail("Guarda el servicio primero.");
        const row = cleanHighlight(body.values);
        if (typeof row === "string") return fail(row);
        await createHighlight(admin.db, serviceId, row);
        break;
      }

      case "updateHighlight": {
        if (typeof body.id !== "string") return fail("Datos inválidos.");
        const row = cleanHighlight(body.values);
        if (typeof row === "string") return fail(row);
        if (!(await updateHighlight(admin.db, serviceId, body.id, row))) return fail("Detalle no encontrado.", 404);
        break;
      }

      case "deleteHighlight":
        if (typeof body.id !== "string") return fail("Datos inválidos.");
        if (!(await deleteHighlight(admin.db, serviceId, body.id))) return fail("Detalle no encontrado.", 404);
        break;

      default:
        return fail("Acción desconocida.");
    }
  } catch (err) {
    if (isDuplicate(err)) return fail("Ya existe un servicio con esa dirección. Elige otra.", 409);
    console.error("[admin/servicios/:id]", err); // shows in the pnpm dev terminal
    return fail("No se pudo guardar. Intenta de nuevo.", 500);
  }

  return data({ ok: true as const }, { headers: admin.headers });
}

// COMPONENTS

export default function AdminServiceEdit({ loaderData }: Route.ComponentProps) {
  // The key gives "new" and each service their own editor. After creating, the URL changes from
  // /new to /<id>: the key changes too, so the editor starts fresh from the saved service.
  return <ServiceEditor key={loaderData.service?.id ?? "new"} service={loaderData.service} />;
}

/** The page: the service form (owns its fields, sends "save") plus the highlights panel. */
function ServiceEditor({ service }: { service: Service | null }) {
  const isNew = !service;

  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  const error = fetcher.state === "idle" && fetcher.data && "error" in fetcher.data ? fetcher.data.error : null;

  const base = toServiceValues(service); // what's saved (from the loader)
  const [form, setForm] = useState(base); // what's typed
  const [saved, setSaved] = useState(false); // shows "Servicio guardado."
  const dirty = differs(form, base);

  const set = <K extends keyof ServiceValues>(key: K, value: ServiceValues[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  };

  // Image upload: its own fetcher, so it doesn't mix with "save"
  const uploader = useFetcher<typeof uploadAction>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [resizing, setResizing] = useState(false);
  const [resizeError, setResizeError] = useState<string | null>(null);

  const uploading = resizing || uploader.state !== "idle";
  const serverError = uploader.data && "error" in uploader.data ? uploader.data.error : null;
  const imageError = uploading ? null : (resizeError ?? serverError);

  const onPickImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so picking the same file again still fires onChange
    if (!file) return;

    setResizeError(null);
    setResizing(true);
    try {
      const body = new FormData();
      body.append("file", await resizeImage(file), "image"); // "file" = the name Upload.ts reads
      uploader.submit(body, { method: "post", action: "/admin/upload", encType: "multipart/form-data" });
    } catch (err) {
      setResizeError(err instanceof Error ? err.message : "No se pudo procesar la imagen.");
    } finally {
      setResizing(false);
    }
  };

  // The upload finished: put the new URL in the form. "Guardar" is what stores it in the service.
  useEffect(() => {
    if (uploader.data && "url" in uploader.data) set("image_url", uploader.data.url);
  }, [uploader.data]);

  // Set while saving: creating ends in a redirect, which the blocker below must let through.
  const submitting = useRef(false);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault(); // the browser already checked the `required` fields
    submitting.current = true;
    fetcher.submit({ intent: "save", values: form } satisfies ServiceEditRequest, {
      method: "post",
      encType: "application/json",
    });
  };

  // After a successful update: take the saved values. The server may have changed them
  // (trimmed text, a slug made from the title), so the form wouldn't match `base` otherwise.
  const succeeded = fetcher.state === "idle" && fetcher.data !== undefined && "ok" in fetcher.data;
  useEffect(() => {
    if (fetcher.state === "idle") submitting.current = false;
    if (!succeeded) return;
    setForm(toServiceValues(service));
    setSaved(true);
  }, [fetcher.state, succeeded]);

  // Unsaved changes warning (only for this form; highlight cards save on their own)
  const blocker = useBlocker(() => dirty && !submitting.current);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Link to="/admin/servicios" className="self-start text-sm text-steel hover:text-charcoal">
          ← Volver a servicios
        </Link>
        <h1 className="text-3xl font-bold text-ink">{isNew ? "Nuevo servicio" : base.title || "Editar servicio"}</h1>
        {/* uses the saved slug, not the one being typed */}
        {!isNew && base.is_active && (
          <a
            href={`/servicios/${base.slug}`}
            target="_blank"
            rel="noreferrer"
            className="self-start text-sm font-semibold text-charcoal underline underline-offset-4 hover:text-primary-dark"
          >
            Ver en el sitio
          </a>
        )}
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {saved && !dirty && <Notice kind="ok">Servicio guardado.</Notice>}

      {blocker.state === "blocked" && (
        <div className="flex flex-wrap items-center gap-3 border-l-4 border-primary bg-paper px-4 py-3">
          <span className="flex-1">Tienes cambios sin guardar. ¿Salir de todas formas?</span>
          <Button variant="ghost" onClick={() => blocker.reset()}>
            Quedarme
          </Button>
          <Button variant="danger" onClick={() => blocker.proceed()}>
            Salir sin guardar
          </Button>
        </div>
      )}

      <form onSubmit={onSubmit}>
        <Panel
          title="Información"
          actions={
            <Button type="submit" disabled={busy || uploading || !dirty}>
              {busy ? "Guardando..." : isNew ? "Crear servicio" : "Guardar"}
            </Button>
          }
        >
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Título *">
              <input required value={form.title} onChange={(e) => set("title", e.target.value)} className={inputClass} />
            </Field>
            <Field
              label="Dirección en el sitio"
              hint={isNew ? "Opcional. Si lo dejas vacío se genera desde el título." : "Cambiarla rompe los enlaces ya compartidos."}
            >
              <div className="flex items-stretch">
                <span className="px-3 flex items-center bg-mist border-2 border-r-0 border-line text-sm text-steel">
                  /servicios/
                </span>
                <input value={form.slug} onChange={(e) => set("slug", e.target.value)} className={inputClass} />
              </div>
            </Field>
          </div>

          <Field label="Descripción corta *" hint="Se muestra en la lista de servicios.">
            <textarea
              required
              rows={3}
              value={form.short_description}
              onChange={(e) => set("short_description", e.target.value)}
              className={`${inputClass} resize-y`}
            />
          </Field>

          <Field label="Descripción completa" hint="Se muestra en la página del servicio. Los saltos de línea se respetan.">
            <textarea
              rows={8}
              value={form.full_description}
              onChange={(e) => set("full_description", e.target.value)}
              className={`${inputClass} resize-y`}
            />
          </Field>

          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Precio" hint='Texto libre, por ejemplo "Desde $150.000" o "A convenir".'>
              <input value={form.price_text} onChange={(e) => set("price_text", e.target.value)} className={inputClass} />
            </Field>
            <Field label="Duración" hint='Texto libre, por ejemplo "8 horas".'>
              <input
                value={form.duration_text}
                onChange={(e) => set("duration_text", e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">Imagen</span>
            <div className="flex flex-wrap items-start gap-4">
              {form.image_url ? (
                <img src={form.image_url} alt="" className="h-32 w-56 object-cover border border-line" />
              ) : (
                <div className="h-32 w-56 bg-mist border-2 border-dashed border-line flex items-center justify-center text-sm text-steel">
                  Sin imagen
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Button variant="dark" disabled={busy || uploading} onClick={() => fileInput.current?.click()}>
                  {uploading ? "Subiendo..." : form.image_url ? "Cambiar imagen" : "Subir imagen"}
                </Button>
                <input ref={fileInput} type="file" accept="image/*" onChange={onPickImage} className="hidden" />
                {form.image_url && (
                  <Button variant="ghost" disabled={uploading} onClick={() => set("image_url", "")}>
                    Quitar imagen
                  </Button>
                )}
                {imageError && <Notice kind="error">{imageError}</Notice>}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => set("is_active", e.target.checked)}
              className="h-5 w-5 accent-primary"
            />
            <span className="font-semibold text-ink">Visible en el sitio</span>
          </label>
        </Panel>
      </form>

      {isNew ? (
        <p className="text-steel">Guarda el servicio para poder agregarle beneficios, pasos y preguntas frecuentes.</p>
      ) : (
        <Highlights highlights={service.highlights ?? []} />
      )}
    </div>
  );
}

/** The list of highlight cards. No fetcher here: each card saves itself. */
function Highlights({ highlights }: { highlights: Highlight[] }) {
  const [adding, setAdding] = useState(false);

  return (
    <Panel
      title="Detalles del servicio"
      actions={
        !adding && (
          <Button variant="dark" onClick={() => setAdding(true)}>
            + Agregar detalle
          </Button>
        )
      }
    >
      <p className="text-sm text-steel -mt-1">Se muestran en la página del servicio agrupados por tipo, en desplegables.</p>

      {adding && <HighlightForm onDone={() => setAdding(false)} />}

      {highlights.length === 0 && !adding && <p className="text-steel">Aún no hay detalles.</p>}

      {highlights.map((h) => (
        <HighlightForm key={h.id} highlight={h} />
      ))}
    </Panel>
  );
}

/** One highlight card, same pattern as TestimonialForm: its own fetcher, its own fields. */
function HighlightForm({ highlight, onDone }: { highlight?: Highlight; onDone?: () => void }) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  const error = fetcher.state === "idle" && fetcher.data && "error" in fetcher.data ? fetcher.data.error : null;

  const base = toHighlightValues(highlight);
  const [draft, setDraft] = useState(base);
  const [savedFlash, setSavedFlash] = useState(false);

  const set = <K extends keyof HighlightValues>(key: K, value: HighlightValues[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const dirty = !highlight || differs(draft, base);

  const send = (body: ServiceEditRequest) => fetcher.submit(body, { method: "post", encType: "application/json" });

  const save = () =>
    highlight
      ? send({ intent: "updateHighlight", id: highlight.id, values: draft })
      : send({ intent: "createHighlight", values: draft });

  const remove = () => {
    if (highlight) send({ intent: "deleteHighlight", id: highlight.id });
  };

  const succeeded = fetcher.state === "idle" && fetcher.data !== undefined && "ok" in fetcher.data;
  useEffect(() => {
    if (!succeeded) return;
    if (!highlight) return onDone?.(); // new card: close it (the saved one appears from the loader)
    setDraft(toHighlightValues(highlight)); // take the saved (trimmed) values
    setSavedFlash(true);
    const timer = setTimeout(() => setSavedFlash(false), 2000);
    return () => clearTimeout(timer);
  }, [succeeded]);

  return (
    <div className={`border-2 p-5 flex flex-col gap-4 ${highlight ? "border-line" : "border-primary bg-primary-soft"}`}>
      <div className="grid gap-4 md:grid-cols-[14rem_1fr]">
        <Field label="Tipo">
          <select
            value={draft.item_type}
            onChange={(e) => set("item_type", e.target.value as Highlight["item_type"])}
            className={inputClass}
          >
            {HIGHLIGHT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Título (opcional)">
          <input value={draft.title} onChange={(e) => set("title", e.target.value)} className={inputClass} />
        </Field>
      </div>
      <Field label="Contenido *">
        <textarea
          rows={3}
          value={draft.content}
          onChange={(e) => set("content", e.target.value)}
          className={`${inputClass} resize-y`}
        />
      </Field>

      {error && <Notice kind="error">{error}</Notice>}

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || !dirty || !draft.content.trim()} onClick={save}>
          {busy ? "Guardando..." : highlight ? "Guardar" : "Agregar"}
        </Button>
        {!highlight && (
          <Button variant="ghost" disabled={busy} onClick={onDone}>
            Cancelar
          </Button>
        )}
        {savedFlash && <span className="text-sm font-semibold text-charcoal">✓ Guardado</span>}
        {highlight && (
          <span className="ml-auto">
            <ConfirmButton disabled={busy} onConfirm={remove} />
          </span>
        )}
      </div>
    </div>
  );
}

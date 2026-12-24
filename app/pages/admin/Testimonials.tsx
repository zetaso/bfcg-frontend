import { useEffect, useState } from "react";
import type { Route } from "./+types/Testimonials";
import { Button, ConfirmButton, Field, Notice, inputClass } from "../../components/admin/ui";
import { createTestimonial, deleteTestimonial, getServices, getTestimonials, reorderTestimonials, updateTestimonial, type TestimonialInput } from "~/lib/.server/adminQueries";
import { requireAdmin } from "~/lib/.server/admin";
import { data, useBlocker, useFetcher } from "react-router";
import { assertSameOrigin } from "~/lib/.server/security";

export type Testimonial = {
  id: string;
  client_name: string;
  client_role: string | null;
  quote: string;
  service_id: string | null;
  is_featured: boolean;
  display_order: number;
};

type Draft = Pick<Testimonial, "client_name" | "quote" | "is_featured"> & {
  client_role: string;
  service_id: string;
};

const toDraft = (t?: Testimonial): Draft => ({
  client_name: t?.client_name ?? "",
  client_role: t?.client_role ?? "",
  quote: t?.quote ?? "",
  service_id: t?.service_id ?? "",
  is_featured: t?.is_featured ?? true,
});

export async function loader({ request }: Route.LoaderArgs) {
  const admin = await requireAdmin(request);   // not logged in → redirected to /admin/login
  const [testimonials, services] = await Promise.all([
    getTestimonials(admin.db),
    getServices(admin.db)
  ]);
  return data({ testimonials, services }, { headers: admin.headers });
}

// What the page can send. One action, three kinds of write, told apart by `intent`.
type TestimonialsRequest =
  | { intent: "create"; values: Draft}
  | { intent: "update"; id: string; values: Draft }
  | { intent: "reorder"; ids: string[] }
  | { intent: "delete"; id: string };

function clean(v: Draft): TestimonialInput | string {
  const client_name = v?.client_name?.trim();
  const quote = v?.quote?.trim();
  if (!client_name) return "El nombre del cliente es obligatorio.";
  if (!quote) return "El testimonio es obligatorio.";
  return {
    client_name,
    quote,
    client_role: v.client_role?.trim() || null,   // "" → null
    service_id: v.service_id || null,             // "Ninguno" → null
    is_featured: v.is_featured === true,
  };
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const admin = await requireAdmin(request);   // outside the try: its redirect must not be caught

  const body = (await request.json()) as TestimonialsRequest;
  const fail = (error: string, status = 400) => data({ error }, { status, headers: admin.headers });

  try {
    switch (body.intent) {
      case "create": {
        const row = clean(body.values);
        if (typeof row === "string") return fail(row);
        await createTestimonial(admin.db, row);
        break;
      }

      case "update": {
        const row = clean(body.values);
        if (typeof row === "string") return fail(row);
        if (typeof body.id !== "string") return fail("Datos inválidos.");
        if (!(await updateTestimonial(admin.db, body.id, row))) return fail("Testimonio no encontrado.", 404);
        break;
      }

      case "reorder":
        if (!Array.isArray(body.ids) || body.ids.length === 0) return fail("Se esperaba una lista de testimonios.");
        await reorderTestimonials(admin.db, body.ids);
        break;

      case "delete":
        if (typeof body.id !== "string") return fail("Datos inválidos.");
        if (!(await deleteTestimonial(admin.db, body.id))) return fail("Testimonio no encontrado.", 404);
        break;

      default:
        return fail("Acción desconocida.");
    }
  } catch (err) {
    console.error("[admin/testimonios]", err);  // shows in the pnpm dev terminal
    return fail("No se pudo guardar. Intenta de nuevo.", 500);
  }

  return data({ ok: true as const }, { headers: admin.headers });
}

export default function AdminTestimonials({ loaderData }: Route.ComponentProps) {
  const orderFetcher = useFetcher<typeof action>();
  const savingOrder = orderFetcher.state !== "idle";
  const orderError = orderFetcher.state === "idle" && orderFetcher.data && "error" in orderFetcher.data ? orderFetcher.data.error : null;

  const [draft, setDraft] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  
  const serverOrder = loaderData.testimonials.map((s) => s.id);
  const byId = new Map(loaderData.testimonials.map((s) => [s.id, s]));
  
  const order = draft
    ? [...draft.filter((id) => byId.has(id)), ...serverOrder.filter((id) => !draft.includes(id))]
    : serverOrder;
  
  const testimonials = order.map((id) => byId.get(id)!);
  const dirty = order.join() !== serverOrder.join();
  const moved = serverOrder.map((v, i) => v !== order[i])

  const saveOrder = () => orderFetcher.submit({ intent: "reorder", ids: order }, { method: "post", encType: "application/json" });
  const discard = () => setDraft(null);
  
  const move = (index: number, delta: -1 | 1) => {
    const next = [...order];
    const [id] = next.splice(index, 1);
    next.splice(index + delta, 0, id);
    setDraft(next);
  };

  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink">Testimonios</h1>
          <p className="mt-2 text-steel">
            Solo los marcados como visibles aparecen en el sitio. Si no hay ninguno visible, la sección se oculta.
          </p>
        </div>
        <Button disabled={adding} onClick={() => setAdding(true)}>+ Nuevo testimonio</Button>
      </div>

      {orderError && <Notice kind="error">{orderError}</Notice>}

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

      {adding &&
        <TestimonialForm
          services={loaderData.services}
          onDone={() => setAdding(false)}
        />
      }

      {testimonials.length === 0 && !adding && (
        <p className="bg-paper border border-line p-8 text-steel">Aún no hay testimonios.</p>
      )}

      {testimonials.map((t, i) => (
        <div key={t.id} className="flex gap-3 items-start">
          <div className="flex flex-col pt-1">
            <button
              type="button"
              aria-label="Subir"
              disabled={i === 0 || savingOrder}
              onClick={() => move(i, -1)}
              className="h-7 w-8 cursor-pointer disabled:cursor-not-allowed bg-paper border border-line text-xs hover:bg-charcoal hover:text-paper disabled:opacity-30 disabled:hover:bg-paper disabled:hover:text-charcoal"
            >
              ▲
            </button>
            <button
              type="button"
              aria-label="Bajar"
              disabled={i === testimonials.length - 1 || savingOrder}
              onClick={() => move(i, 1)}
              className="h-7 w-8 cursor-pointer disabled:cursor-not-allowed bg-paper border border-t-0 border-line text-xs hover:bg-charcoal hover:text-paper disabled:opacity-30 disabled:hover:bg-paper disabled:hover:text-charcoal"
            >
              ▼
            </button>
          </div>
          <div className={`flex-1 min-w-0 border-l-4 ${moved[i] ? "border-primary" : "border-transparent"}`}>
            <TestimonialForm
              testimonial={t}
              services={loaderData.services}
            />
          </div>
        </div>
      ))}

      <div className="flex gap-2 justify-end">
        <Button variant="ghost" disabled={!dirty || savingOrder} onClick={discard}>
          Descartar
        </Button>
        <Button disabled={!dirty || savingOrder} onClick={saveOrder}>
          {savingOrder ? "Guardando..." : "Guardar orden"}
        </Button>
      </div>
    </div>
  );
}

function TestimonialForm({
  testimonial,
  services,
  onDone,
}: {
  testimonial?: Testimonial;
  services: { id: string; title: string }[];
  onDone?: () => void;
}) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  const error = fetcher.state === "idle" && fetcher.data && "error" in fetcher.data ? fetcher.data.error : null;

  const base = toDraft(testimonial);
  const [draft, setDraft] = useState(() => toDraft(testimonial));
  const [savedFlash, setSavedFlash] = useState(false);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const dirty = !testimonial || (Object.keys(draft) as (keyof Draft)[]).some((k) => draft[k] !== base[k]);
  const valid = draft.client_name.trim() && draft.quote.trim();

  // The form sends three kinds of request, so here `send` is useful
  const send = (body: TestimonialsRequest) => fetcher.submit(body, { method: "post", encType: "application/json" });
  
  const save = () =>
    testimonial
      ? send({ intent: "update", id: testimonial.id, values: draft })   // was `update` in the page
      : send({ intent: "create", values: draft });                       // was `create` in the page

  const remove = () => {                                                  // was `remove` in the page
    if (testimonial) send({ intent: "delete", id: testimonial.id });
  };

  // When this card's request finishes successfully
  const succeeded = fetcher.state === "idle" && fetcher.data !== undefined && "ok" in fetcher.data;
  useEffect(() => {
    if (!succeeded) return;
    if (!testimonial) return onDone?.();        // new form: close it (the new card appears from the loader)
    setSavedFlash(true);                        // existing card: "✓ Guardado" for 2 seconds
    const timer = setTimeout(() => setSavedFlash(false), 2000);
    return () => clearTimeout(timer);
  }, [succeeded]);
    
  return (
    <div
      className={`border-2 p-6 flex flex-col gap-4 ${
        testimonial ? `bg-paper border-line ${base.is_featured ? "" : "opacity-70"}` : "bg-primary-soft border-primary"
      }`}
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Nombre del cliente *">
          <input value={draft.client_name} onChange={(e) => set("client_name", e.target.value)} className={inputClass} />
        </Field>
        <Field label="Cargo o empresa">
          <input value={draft.client_role} onChange={(e) => set("client_role", e.target.value)} className={inputClass} />
        </Field>
        <Field label="Servicio relacionado">
          <select value={draft.service_id} onChange={(e) => set("service_id", e.target.value)} className={inputClass}>
            <option value="">Ninguno</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Testimonio *">
        <textarea
          rows={4}
          value={draft.quote}
          onChange={(e) => set("quote", e.target.value)}
          className={`${inputClass} resize-y`}
        />
      </Field>

      <label className="flex items-center gap-3 cursor-pointer select-none self-start">
        <input
          type="checkbox"
          checked={draft.is_featured}
          onChange={(e) => set("is_featured", e.target.checked)}
          className="h-5 w-5 accent-primary"
        />
        <span className="font-semibold text-ink">Visible en el sitio</span>
      </label>

      {error && <Notice kind="error">{error}</Notice>}

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || !dirty || !valid} onClick={save}>
          {busy ? "Guardando..." : testimonial ? "Guardar" : "Agregar"}
        </Button>
        {!testimonial && (
          <Button variant="ghost" disabled={busy} onClick={onDone}>
            Cancelar
          </Button>
        )}
        {savedFlash && <span className="text-sm font-semibold text-charcoal">✓ Guardado</span>}
        {testimonial && (
          <span className="ml-auto">
            <ConfirmButton disabled={busy} onConfirm={remove} />
          </span>
        )}
      </div>
    </div>
  );
}

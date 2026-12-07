import { data, Link, useBlocker, useFetcher } from "react-router";
import type { Route } from "./+types/Services";
import { Button, ConfirmButton, Notice } from "../../components/admin/ui";
import { requireAdmin } from "~/lib/.server/admin";
import { assertSameOrigin } from "~/lib/.server/security";
import { getServices, setServiceActive, reorderServices, deleteService } from "~/lib/.server/adminQueries";
import { useEffect, useId, useState } from "react";

import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"; // optional, needs `pnpm add @dnd-kit/modifiers`
import { CSS } from "@dnd-kit/utilities";

export type Highlight = {
  id: string;
  service_id: string;
  item_type: "benefit" | "step" | "faq";
  title: string | null;
  content: string;
  display_order: number;
};

export type Service = {
  id: string;
  slug: string;
  title: string;
  short_description: string;
  full_description: string | null;
  price_text: string | null;
  duration_text: string | null;
  image_url: string | null;
  is_active: boolean;
  display_order: number;
  highlights?: Highlight[];
};

export async function loader({ request }: Route.LoaderArgs) {
  const admin = await requireAdmin(request);   // not logged in → redirected to /admin/login
  const services = await getServices(admin.db);
  return data({ services }, { headers: admin.headers });
}

// What the page can send. One action, three kinds of write, told apart by `intent`.
type ServicesRequest =
  | { intent: "toggle"; id: string; active: boolean }
  | { intent: "reorder"; ids: string[] }
  | { intent: "delete"; id: string };

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const admin = await requireAdmin(request);   // outside the try: its redirect must not be caught

  const body = (await request.json()) as ServicesRequest;
  const fail = (error: string, status = 400) => data({ error }, { status, headers: admin.headers });

  try {
    switch (body.intent) {
      case "toggle":
        if (typeof body.id !== "string" || typeof body.active !== "boolean") return fail("Datos inválidos.");
        await setServiceActive(admin.db, body.id, body.active);
        break;

      case "reorder":
        if (!Array.isArray(body.ids) || body.ids.length === 0) return fail("Se esperaba una lista de servicios.");
        await reorderServices(admin.db, body.ids);
        break;

      case "delete":
        if (typeof body.id !== "string") return fail("Datos inválidos.");
        if (!(await deleteService(admin.db, body.id))) return fail("Servicio no encontrado.", 404);
        break;

      default:
        return fail("Acción desconocida.");
    }
  } catch (err) {
    console.error("[admin/servicios]", err);  // shows in the pnpm dev terminal
    return fail("No se pudo guardar. Intenta de nuevo.", 500);
  }

  return data({ ok: true as const }, { headers: admin.headers });
}

export default function AdminServices({ loaderData }: Route.ComponentProps) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";
  const error = fetcher.state === "idle" && fetcher.data && "error" in fetcher.data ? fetcher.data.error : null;
  const savingOrder = busy && (fetcher.json as ServicesRequest | undefined)?.intent === "reorder";

  const [draft, setDraft] = useState<string[] | null>(null);

  // The order on screen: the server's order, or the unsaved draft from drag-and-drop.
  const serverOrder = loaderData.services.map((s) => s.id);
  const byId = new Map(loaderData.services.map((s) => [s.id, s]));
  
  // Keep the draft's order, but drop ids that were deleted and add new ones at the end
  const order = draft
    ? [...draft.filter((id) => byId.has(id)), ...serverOrder.filter((id) => !draft.includes(id))]
    : serverOrder;
  
  const services = order.map((id) => byId.get(id)!).filter(Boolean);
  const dirty = order.join() !== serverOrder.join();
  const moved = serverOrder.map((v, i) => v !== order[i])

  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // send a request to this page's action, as JSON
  const send = (body: ServicesRequest) => fetcher.submit(body, { method: "post", encType: "application/json" });

  const saveOrder = () => send({ intent: "reorder", ids: order });
  const discard = () => setDraft(null);

  const toggleActive = (s: Service) => send({ intent: "toggle", id: s.id, active: !s.is_active });
  const remove = (s: Service) => send({ intent: "delete", id: s.id });
  
  const dndId = useId(); // stable id: prevents a hydration mismatch with SSR
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), // a click on the handle isn't a drag
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setDraft(arrayMove(order, order.indexOf(String(active.id)), order.indexOf(String(over.id))));
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink">Servicios</h1>
          <p className="mt-2 text-steel">
            Los servicios ocultos no aparecen en el sitio. Arrastra y suelta los elementos para cambiar el orden.
          </p>
        </div>
        <Link
          to="/admin/servicios/new"
          className="px-5 py-3 bg-primary text-charcoal text-sm font-bold uppercase tracking-wide hover:bg-primary-dark"
        >
          + Nuevo servicio
        </Link>
      </div>

      {error && <Notice kind="error">{error}</Notice>}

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

      {services.length === 0 ? (
        <p className="bg-paper border border-line p-8 text-steel">Aún no hay servicios.</p>
      ) : (
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
          <SortableContext items={order} strategy={verticalListSortingStrategy}>
            <ul className="flex flex-col gap-px bg-line border border-line">
              {services.map((s, i) => (
                <SortableRow key={s.id} service={s} highlight={moved[i]}>
                  {s.image_url ? (
                    <img src={s.image_url} alt="" loading="lazy" decoding="async" className="h-14 w-20 object-cover border border-line" />
                  ) : (
                    <div className="h-14 w-20 bg-mist border border-line" />
                  )}

                  <div className="flex-1 min-w-48">
                    <div className="flex items-center gap-2">
                      <h2 className="font-semibold text-ink">{s.title}</h2>
                      {!s.is_active && (
                        <span className="px-2 py-0.5 text-xs font-bold uppercase bg-mist text-steel">Oculto</span>
                      )}
                    </div>
                    <p className="text-sm text-steel line-clamp-1">{s.short_description}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" disabled={busy} onClick={() => toggleActive(s)}>
                      {s.is_active ? "Ocultar" : "Mostrar"}
                    </Button>
                    <Link
                      to={`/admin/servicios/${s.id}`}
                      className="px-4 flex items-center text-sm font-bold uppercase tracking-wide bg-charcoal text-paper hover:bg-graphite"
                    >
                      Editar
                    </Link>
                    <ConfirmButton disabled={busy} onConfirm={() => remove(s)} />
                  </div>


                </SortableRow>
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <div className="flex gap-2 justify-end">
        <Button variant="ghost" disabled={!dirty || busy} onClick={discard}>
          Descartar
        </Button>
        <Button disabled={!dirty || busy} onClick={saveOrder}>
          {savingOrder ? "Guardando..." : "Guardar cambios"}
        </Button>
      </div>
    </div>
  );
}

function SortableRow({ service, highlight, children }: { service: Service; highlight: boolean; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: service.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`bg-paper flex flex-wrap items-center gap-4 p-4 border-l-4 ${isDragging ? "relative z-10 shadow-lg" : ""} ${service.is_active ? "" : "opacity-60"} ${highlight ? "border-primary" : "border-transparent"}`}
    >
      {/* the drag handle: only this starts a drag, so the buttons still work */}
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Mover ${service.title}`}
        className="self-stretch cursor-grab touch-none px-2 text-steel active:cursor-grabbing"
      >
        ⠿
      </button>
      {children}
    </li>
  );
}
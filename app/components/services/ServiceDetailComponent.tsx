import { useState } from "react";
import { Link } from "react-router";
import { IconPlus } from "@tabler/icons-react";

type Highlight = {
  id: string;
  item_type?: string;
  title?: string | null;
  content: string;
};

const TYPE_LABELS: Record<string, string> = {
  benefit: "Beneficios",
  step: "Proceso",
  faq: "Preguntas frecuentes",
};

export default function ServiceDetailComponent({ service }: { service: any }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const highlights: Highlight[] = Array.isArray(service.highlights) ? service.highlights : [];
  const groups = Object.entries(
    highlights.reduce<Record<string, Highlight[]>>((acc, h) => {
      const key = h.item_type ?? "benefit";
      (acc[key] ??= []).push(h);
      return acc;
    }, {}),
  );

  return (
    <section className="bg-mist pt-20 min-h-screen">
      <div className="bg-ink">
        <div className="max-w-300 mx-auto px-4 py-14 flex flex-col gap-4">
          <Link to="/servicios" className="self-start text-sm text-paper/70 hover:text-primary uppercase tracking-wide">
            ← Servicios
          </Link>
          <h1 className="text-4xl md:text-5xl font-bold text-paper">
            {service.title}
          </h1>
          <span className="h-1 w-20 bg-primary" />
        </div>
      </div>

      <div className="max-w-300 mx-auto px-4 py-14">
        <div className="grid gap-10 md:grid-cols-3">
          <div className="md:col-span-2 bg-paper border border-line">
            {service.image_url && (
              <img src={service.image_url} alt={service.title} decoding="async" className="w-full aspect-video object-cover" />
            )}
            <div className="p-8 md:p-10 flex flex-col gap-8">
              
              <p className="text-lg md:text-xl text-charcoal leading-relaxed whitespace-pre-line">
                {service.full_description ?? service.short_description}
              </p>

              {groups.length > 0 && (
                <div className="border-y border-line divide-y divide-line">
                  {groups.map(([type, items], index) => {
                    const isOpen = openIndex === index;
                    return (
                      <div key={type}>
                        <h2>
                          <button
                            type="button"
                            onClick={() => setOpenIndex(isOpen ? null : index)}
                            aria-expanded={isOpen}
                            aria-controls={`detalle-${type}`}
                            className="group w-full flex justify-between items-center gap-4 py-5 text-left font-display text-xl
                              font-semibold text-ink cursor-pointer"
                          >
                            <span className="group-hover:underline decoration-primary decoration-2 underline-offset-8">
                              {TYPE_LABELS[type] ?? type}
                            </span>
                            <IconPlus
                              size={22}
                              aria-hidden="true"
                              className={`shrink-0 text-steel transition-transform duration-200 ${isOpen ? "rotate-135" : ""}`}
                            />
                          </button>
                        </h2>
                        {/* Always rendered (so search engines see it); 0fr → 1fr animates the height */}
                        <div
                          id={`detalle-${type}`}
                          inert={!isOpen}
                          className={`grid transition-[grid-template-rows] duration-200 ease-out
                            ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                        >
                          <div className="overflow-hidden">
                            <div className="flex flex-col gap-6 pb-7">
                              {items.map((h) => (
                                <div key={h.id}>
                                  {h.title && <h3 className="font-semibold text-ink mb-1">{h.title}</h3>}
                                  <p className="text-charcoal leading-relaxed whitespace-pre-line">{h.content}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <aside className="self-start bg-charcoal text-paper p-8 flex flex-col gap-5 border-t-8 border-primary">
            {service.price_text && (
              <div>
                <span className="block text-xs uppercase tracking-widest text-paper/60">Valor</span>
                <span className="font-display text-2xl font-bold">{service.price_text}</span>
              </div>
            )}
            {service.duration_text && (
              <div>
                <span className="block text-xs uppercase tracking-widest text-paper/60">Duración</span>
                <span className="font-display text-xl font-semibold">{service.duration_text}</span>
              </div>
            )}
            <Link
              to="/#contacto"
              className="text-center px-6 py-3 bg-primary text-charcoal font-bold uppercase tracking-wide
                hover:bg-primary-dark transition-colors duration-150"
            >
              Solicitar asesoría
            </Link>
          </aside>
        </div>
      </div>
    </section>
  );
}

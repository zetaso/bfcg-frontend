import { useEffect, useState, type FormEvent } from "react";
import { useFetcher } from "react-router";
import type { action } from "~/pages/Contact";
import SectionTitle from "./SectionTitle";
import { useSettings } from "../lib/settings";
import { IconBrandInstagram, IconBrandLinkedin, IconBrandWhatsapp, IconMail } from "@tabler/icons-react";
import Turnstile from "./Turnstile";

type Field = "nombre" | "apellido" | "email" | "telefono" | "mensaje";

const FIELDS: { name: Field; label: string; type: string }[] = [
  { name: "nombre", label: "Nombre", type: "text" },
  { name: "apellido", label: "Apellido", type: "text" },
  { name: "email", label: "Correo electrónico", type: "email" },
  { name: "telefono", label: "Número de teléfono", type: "tel" },
];

const EMPTY: Record<Field, string> = { nombre: "", apellido: "", email: "", telefono: "", mensaje: "" };

const inputClass = (hasError: boolean) =>
  `w-full h-12 px-3 bg-paper text-charcoal placeholder:text-steel border-2 outline-none
   focus:border-primary ${hasError ? "border-danger" : "border-paper"}`;

export default function ContactComponent({ siteKey }: { siteKey: string }) {
  const t = useSettings();
  const [values, setValues] = useState(EMPTY);

  // A channel whose value is cleared in site_settings is hidden.
  const email = t("contact.email").trim();
  const channels = [
    { icon: <IconBrandLinkedin stroke={1.25}/>, label: "LinkedIn", href: t("contact.linkedin_url").trim() },
    { icon: <IconBrandWhatsapp stroke={1.25}/>, label: "WhatsApp", href: t("contact.whatsapp_url").trim() },
    { icon: <IconMail stroke={1.25}/>, label: email, href: email && `mailto:${email}` },
    { icon: <IconBrandInstagram stroke={1.25}/>, label: "Instagram", href: t("contact.instagram_url").trim() },
  ].filter((c) => c.href);
  const [errors, setErrors] = useState<Partial<Record<Field, boolean>>>({});

  const fetcher = useFetcher<typeof action>();
  const sending = fetcher.state !== "idle";
  const result = sending ? undefined : fetcher.data;

  const [touched, setTouched] = useState(false); // load Turnstile only when someone uses the form
  const [attempt, setAttempt] = useState(0); // each token works once: a new key makes a new widget

  useEffect(() => {
    if (!fetcher.data) return;
    setAttempt((n) => n + 1);
    if (fetcher.data.ok) setValues(EMPTY);
    else setErrors(Object.fromEntries(fetcher.data.fields.map((f) => [f, true])));
  }, [fetcher.data]);

  const update = (name: Field, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: false }));
  };

  const onSubmit = (e: FormEvent) => {
    const missing = Object.fromEntries(
      (Object.keys(values) as Field[]).map((k) => [k, !values[k].trim()]),
    );
    setErrors(missing);
    if (Object.values(missing).some(Boolean)) e.preventDefault();
  };

  return (
    <section id="contacto" className="bg-mist py-20 scroll-mt-20">
      <div className="mx-auto max-w-300 px-4 flex flex-col gap-14">
        <SectionTitle title={t("contact.title")} />

        <div className="flex flex-col md:flex-row gap-0 border border-charcoal">
          <fetcher.Form
            method="post"
            action="/contacto"
            onSubmit={onSubmit}
            onFocus={() => setTouched(true)}
            noValidate
            className="relative md:w-2/3 bg-graphite p-8 md:p-10 flex flex-col gap-5"
          >
            <h3 className="text-2xl font-semibold text-paper">{t("contact.form_title")}</h3>
            <div className="grid gap-5 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <input
                  key={f.name}
                  type={f.type}
                  value={values[f.name]}
                  onChange={(e) => update(f.name, e.target.value)}
                  placeholder={errors[f.name] ? `${f.label} es obligatorio` : f.label}
                  aria-invalid={errors[f.name] || undefined}
                  className={inputClass(!!errors[f.name])}
                  name={f.name}
                  aria-label={f.label}
                />
              ))}
            </div>
            <textarea
              value={values.mensaje}
              onChange={(e) => update("mensaje", e.target.value)}
              placeholder={errors.mensaje ? "El mensaje es obligatorio" : "Mensaje"}
              aria-invalid={errors.mensaje || undefined}
              className={`${inputClass(!!errors.mensaje)} h-40 py-3 resize-none`}
              name="mensaje"
              aria-label="Mensaje"
            />
            {/* Honeypot: off-screen, only bots fill it */}
            <div aria-hidden="true" className="absolute -left-[9999px]">
              <input name="sitio_web" tabIndex={-1} autoComplete="off" />
            </div>
            {touched && <Turnstile key={attempt} siteKey={siteKey} />}
            {result?.ok && (
              <p role="status" className="border-l-4 border-primary bg-paper px-4 py-3 text-charcoal">
                {t("contact.success_message")}
              </p>
            )}
            {result && !result.ok && (
              <p role="alert" className="border-l-4 border-danger bg-paper px-4 py-3 text-danger">
                {result.message ?? t("contact.error_message")}
              </p>
            )}
            <button
              type="submit"
              disabled={sending}
              className="self-start px-8 py-3 bg-primary text-charcoal font-bold uppercase tracking-wide cursor-pointer
                hover:bg-primary-dark transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {sending ? "Enviando..." : t("contact.submit_label")}
            </button>
          </fetcher.Form>

          <div className="md:w-1/3 bg-ink p-8 md:p-10 flex flex-col gap-6">
            <h3 className="text-2xl font-semibold text-paper">{t("contact.channels_title")}</h3>
            <ul className="flex flex-col">
              {channels.map((c) => (
                <li key={c.href} className="border-b border-paper/20">
                  <a
                    href={c.href}
                    target={c.href.startsWith("http") ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 py-4 text-lg text-paper border-l-4 border-transparent
                      hover:border-primary hover:pl-3 hover:text-primary transition-all duration-150"
                  >
                    {c.icon}
                    {c.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

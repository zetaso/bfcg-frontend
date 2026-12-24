// The design of the contact form's email. Change colors, texts and layout here.
// Email apps ignore <style> and most modern CSS, so it's tables and inline styles.

export type ContactMessage = {
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  mensaje: string;
};

// Same palette as app/app.css
const COLORS = {
  primary: "#f1c30d",
  ink: "#292929",
  steel: "#727272",
  line: "#d4d4d4",
  mist: "#efefef",
  paper: "#ffffff",
};
const FONT = "font-family: Arial, Helvetica, sans-serif;";

const TEXTS = {
  brand: "BFCG",
  title: "Nuevo mensaje desde el sitio web",
  reply: "Responder por correo",
  footer: "Enviado desde el formulario de contacto. También puedes usar “Responder”: le llegará a quien escribió.",
};

/** Visitors write these values: without this they could put their own HTML in the email. */
const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const row = (label: string, value: string) => `
  <tr>
    <td style="${FONT} padding: 10px 16px 10px 0; border-bottom: 1px solid ${COLORS.line}; color: ${COLORS.steel}; font-size: 13px; white-space: nowrap; vertical-align: top;">${label}</td>
    <td width="100%" style="${FONT} padding: 10px 0; border-bottom: 1px solid ${COLORS.line}; color: ${COLORS.ink}; font-size: 15px; word-break: break-word;">${value}</td>
  </tr>`;

export function contactEmail(m: ContactMessage) {
  const name = `${m.nombre} ${m.apellido}`.replace(/\s+/g, " ");
  const mailto = `mailto:${encodeURIComponent(m.email).replace("%40", "@")}`;
  const link = `color: ${COLORS.ink}; text-decoration: underline;`;

  const html = `<!DOCTYPE html>
<html lang="es">
<body style="margin: 0; padding: 0; background: ${COLORS.mist};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: ${COLORS.mist};">
<tr><td align="center" style="padding: 24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; background: ${COLORS.paper}; text-align: left;">
    <tr><td style="${FONT} padding: 24px 32px; background: ${COLORS.ink};">
      <div style="color: ${COLORS.primary}; font-size: 14px; font-weight: bold; letter-spacing: 1px;">${TEXTS.brand}</div>
      <div style="padding-top: 6px; color: ${COLORS.paper}; font-size: 20px; font-weight: bold;">${TEXTS.title}</div>
    </td></tr>
    <tr><td style="padding: 22px 32px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row("Nombre", escapeHtml(name))}
        ${row("Correo", `<a href="${mailto}" style="${link}">${escapeHtml(m.email)}</a>`)}
        ${row("Teléfono", escapeHtml(m.telefono))}
      </table>
    </td></tr>
    <tr><td style="${FONT} padding: 24px 32px; color: ${COLORS.ink}; font-size: 16px; line-height: 1.6; word-break: break-word;">
      ${escapeHtml(m.mensaje).replace(/\r?\n/g, "<br>")}
    </td></tr>
    <tr><td style="padding: 0 32px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background: ${COLORS.primary};">
        <a href="${mailto}" style="${FONT} display: inline-block; padding: 12px 24px; color: ${COLORS.ink}; font-size: 14px; font-weight: bold; text-decoration: none;">${TEXTS.reply}</a>
      </td></tr></table>
    </td></tr>
    <tr><td style="${FONT} padding: 16px 32px; border-top: 1px solid ${COLORS.line}; color: ${COLORS.steel}; font-size: 12px; line-height: 1.5;">
      ${TEXTS.footer}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  return {
    subject: `Mensaje web de ${name}`,
    html,
    // Shown by apps that don't display HTML; also helps to stay out of spam
    text: `Nombre: ${name}\nCorreo: ${m.email}\nTeléfono: ${m.telefono}\n\n${m.mensaje}`,
  };
}

import { data, Form, redirect, useNavigation, useSearchParams } from "react-router";
import { authClient } from "~/lib/.server/supabase";
import { readTokens, setSessionCookies, signOutAtSupabase, touchSession } from "~/lib/.server/session";
import { requireAdmin } from "~/lib/.server/admin";
import { assertSameOrigin, loginAllowed } from "~/lib/.server/security";
import type { Route } from "./+types/Login";
import { inputClass } from "~/components/admin/ui";

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  if (!(await loginAllowed(request))) {
    return data({ error: "Demasiados intentos. Espera un minuto e inténtalo de nuevo." }, { status: 429 });
  }

  // Was req.body. Now the form fields, by their `name`
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) {
    return data({ error: "Correo y contraseña son obligatorios." }, { status: 400 });
  }

  // From here on it's authController.login almost line by line
  const { data: auth, error } = await authClient().auth.signInWithPassword({ email, password });
  if (error || !auth.session) {
    return data({ error: "Correo o contraseña incorrectos." }, { status: 401 });
  }

  const checked = await touchSession(auth.session.access_token);
  if (checked.jwtError || checked.result.status !== "ok") {
    await signOutAtSupabase(auth.session.access_token);
    const notAdmin = !checked.jwtError && checked.result.status === "not_admin";
    return data(
      { error: notAdmin ? "Esta cuenta no tiene permisos de administrador." : "No se pudo iniciar sesión." },
      { status: notAdmin ? 403 : 401 },
    );
  }

  // Was setSessionCookies(res, ...) + res.json(...). Now: cookies on a redirect
  const headers = new Headers();
  await setSessionCookies(headers, auth.session, checked.result.expires_at);
  throw redirect("/admin", { headers });
}

// Already logged in? Skip the form.
export async function loader({ request }: Route.LoaderArgs) {
  const { accessToken, refreshToken } = await readTokens(request);
  if (!accessToken && !refreshToken) return null;
  try {
    const admin = await requireAdmin(request);
    throw redirect("/admin", { headers: admin.headers });
  } catch (e) {
    if (e instanceof Response && e.headers.get("Location") === "/admin") throw e;
    return null; // invalid session: show the form
  }
}

const EXPIRED_MESSAGES: Record<string, string> = {
  idle: "Tu sesión se cerró por inactividad. Vuelve a iniciar sesión.",
  absolute: "Tu sesión alcanzó su duración máxima. Vuelve a iniciar sesión.",
  not_admin: "Esta cuenta no tiene permisos de administrador.",
  "1": "Tu sesión expiró. Vuelve a iniciar sesión.",
};

export default function AdminLogin({ actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const notice = EXPIRED_MESSAGES[params.get("expired") ?? ""];
  const busy = useNavigation().state === "submitting";   // replaces your busy useState

  return (
    <div className="min-h-screen flex justify-center items-center px-4">
      {/* <Form method="post">: no onSubmit and no useState for email/password.
          Each input only needs a `name`; the action reads it with form.get("email"). */}
      <Form
        method="post"
        className="w-full max-w-100 bg-paper border-t-8 border-primary p-10 flex flex-col gap-5"
      >
        <img src="/assets/logo.png" alt="BFCG" className="self-center bg-paper p-2" />
        <h1 className="text-2xl font-semibold text-charcoal text-center">Panel de administración</h1>

        <input
          type="email"
          name="email"
          autoComplete="username"
          required
          placeholder="Correo"
          className={inputClass}
        />
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          placeholder="Contraseña"
          className={inputClass}
        />

        {notice && !actionData?.error && (
          <p className="border-l-4 border-primary bg-primary-soft px-3 py-2 text-sm text-charcoal">{notice}</p>
        )}
        {actionData?.error && (
          <p className="border-l-4 border-danger bg-paper px-3 py-2 text-sm text-danger">{actionData.error}</p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="h-12 bg-primary text-charcoal text-lg font-bold uppercase hover:bg-primary-dark
            cursor-pointer transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {busy ? "Ingresando..." : "Ingresar"}
        </button>
      </Form>
    </div>
  );
}

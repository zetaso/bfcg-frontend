import { redirect } from "react-router";
import type { Route } from "./+types/Logout";
import { requireAdmin } from "~/lib/.server/admin";
import { clearSessionCookies, signOutAtSupabase } from "~/lib/.server/session";
import { assertSameOrigin } from "~/lib/.server/security";

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  try {
    const admin = await requireAdmin(request);
    await admin.db.rpc("admin_session_revoke", { others: false });
    await signOutAtSupabase(admin.accessToken, "local");
  } catch (e) {
    if (!(e instanceof Response)) throw e; // session already gone: just clear the cookies
  }
  const headers = new Headers();
  await clearSessionCookies(headers);
  return redirect("/admin/login", { headers });
}
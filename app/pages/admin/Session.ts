// pages/admin/Session.ts: SessionWatcher's keep-alive calls this
import { data } from "react-router";
import type { Route } from "./+types/Session";
import { requireAdmin } from "~/lib/.server/admin";

export async function loader({ request }: Route.LoaderArgs) {
  const admin = await requireAdmin(request);
  return data(
    {
      email: admin.user.email,
      session: {
        idle_timeout_seconds: admin.session.idle_timeout_seconds,
        expires_at: admin.session.expires_at,
      },
    },
    { headers: admin.headers }, // refreshed cookies, if the token was renewed
  );
}
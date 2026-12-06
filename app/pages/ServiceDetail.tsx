import { data } from "react-router";
import ServiceDetailComponent from "../components/services/ServiceDetailComponent";
import type { Route } from "./+types/ServiceDetail";
import { getServiceBySlug } from "~/lib/.server/queries";

export async function loader({ params }: Route.LoaderArgs) {
  const service = await getServiceBySlug(params.slug);
  // A real 404 status, so search engines drop unknown or deactivated services.
  if (!service) throw data(null, { status: 404 });
  return { service };
}

export default function ServiceDetail({ loaderData }: Route.ComponentProps) {
  return <ServiceDetailComponent service={loaderData.service} />;
}

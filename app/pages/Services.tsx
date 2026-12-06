import ServicesComponent from "~/components/services/ServicesComponent";
import type { Route } from "./+types/Services";
import { getActiveServices } from "~/lib/.server/queries";

export async function loader() {
  return {
    services: await getActiveServices()
  }
};

export default function Services({ loaderData }: Route.ComponentProps) {
  return (
    <div className="pt-20">
      <ServicesComponent services={loaderData.services} />
    </div>
  );
}

import HeroComponent from "../components/HeroComponent";
import AboutComponent from "../components/AboutComponent";
import ServicesComponent from "../components/services/ServicesComponent";
import TestimonialsComponent from "../components/TestimonialsComponent";
import ContactComponent from "../components/ContactComponent";
import { getActiveServices, getTestimonials } from "~/lib/.server/queries";
import type { Route } from "./+types/Home";
import { getEnv } from "~/lib/.server/env";

export async function loader() {
  const [services, testimonials] = await Promise.all([getActiveServices(), getTestimonials()]);
  return { services, testimonials, siteKey: getEnv("TURNSTILE_SITE_KEY") };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <div>
      <HeroComponent/>
      <AboutComponent/>
      <ServicesComponent services={loaderData.services}/>
      <TestimonialsComponent testimonials={loaderData.testimonials}/>
      <ContactComponent siteKey={loaderData.siteKey} />
    </div>
  );
}
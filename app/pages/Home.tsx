import HeroComponent from "../components/HeroComponent";
import AboutComponent from "../components/AboutComponent";
import ServicesComponent from "../components/services/ServicesComponent";
import TestimonialsComponent from "../components/TestimonialsComponent";
import ContactComponent from "../components/ContactComponent";
import { getActiveServices, getTestimonials } from "~/lib/.server/queries";
import type { Route } from "./+types/Home";

export async function loader() {
  const [services, testimonials] = await Promise.all([getActiveServices(), getTestimonials()]);
  return { services, testimonials };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <div>
      <HeroComponent/>
      <AboutComponent/>
      <ServicesComponent services={loaderData.services}/>
      <TestimonialsComponent testimonials={loaderData.testimonials}/>
      <ContactComponent/>
    </div>
  );
}
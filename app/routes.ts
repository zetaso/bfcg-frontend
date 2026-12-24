import {
    type RouteConfig,
    index,
    layout,
    route
} from "@react-router/dev/routes";

export default [
    layout("./layouts/Main.tsx", [
        index("./pages/Home.tsx"),
        route("servicios", "./pages/Services.tsx"),
        route("servicios/:slug", "./pages/ServiceDetail.tsx"),
    ]),

    // route("login", "./pages/Login.tsx"),

    // admin panel: login is outside the guarded layout
    route("admin/login", "./pages/admin/Login.tsx"),
    route("admin/logout", "./pages/admin/Logout.ts"),
    route("admin/session", "./pages/admin/Session.ts"),
    route("admin/upload", "./pages/admin/Upload.ts"),
    route("contacto", "./pages/Contact.ts"),
    route("admin", "./layouts/Admin.tsx", [
        index("./pages/admin/Settings.tsx"),
        route("servicios", "./pages/admin/Services.tsx"),
        route("servicios/:id", "./pages/admin/ServiceEdit.tsx"),
        route("testimonios", "./pages/admin/Testimonials.tsx"),
    ]),

] satisfies RouteConfig;
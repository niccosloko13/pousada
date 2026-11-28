import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/admin/",
    name: "Pousada Paraíso das Pedrinhas — Administração",
    short_name: "Pousada Admin",
    description: "Painel administrativo da Pousada Paraíso das Pedrinhas",
    start_url: "/admin/login",
    scope: "/admin/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    background_color: "#f1f5f9",
    theme_color: "#0f766e",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}

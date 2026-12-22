import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const path = id.replace(/\\/g, "/");
          if (
            path.includes("/node_modules/recharts/") ||
            path.includes("/node_modules/d3-") ||
            path.includes("/node_modules/victory-vendor/")
          ) return "charts";
          if (/\/node_modules\/(react|react-dom|react-is|scheduler)\//.test(path)) return "react-vendor";
          if (/\/node_modules\/(leaflet|react-leaflet|@react-leaflet)\//.test(path)) return "map-vendor";
          if (path.includes("/node_modules/lucide-react/")) return "icons";
        },
      },
    },
  },
});

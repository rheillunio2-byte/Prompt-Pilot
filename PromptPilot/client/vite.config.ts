import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// PP_API_URL lets the browser tests point the dev/preview proxy at a test API server instead of the default.
const api = process.env.PP_API_URL ?? "http://localhost:3001";
export default defineConfig({ plugins: [react()], server: { port: 5173, proxy: { "/api": api } } });

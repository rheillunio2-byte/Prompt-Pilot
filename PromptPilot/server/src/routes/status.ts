import { Router } from "express";
import type { Registry } from "../providers/index.js";

// Reports which providers exist and whether a key is configured. Never returns the key itself.
export function createStatusRouter(registry: Registry) {
  const router = Router();
  router.get("/", (_req, res) => {
    res.json({
      status: "ok",
      providers: registry.list().map(p => ({ id: p.id, name: p.name, configured: p.isConfigured(), envVar: p.envVar, models: p.models }))
    });
  });
  return router;
}

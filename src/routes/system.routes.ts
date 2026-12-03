import { Router } from "express";

import { createSystemHealthHandler } from "../controllers/system.controller";

import type { GatewayConfig } from "../types/gateway";

export const createSystemRouter = (config: GatewayConfig): Router => {
  const router = Router();

  router.get("/api/v1/admin/system/health", createSystemHealthHandler(config));

  return router;
};

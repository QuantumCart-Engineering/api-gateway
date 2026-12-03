import { Router } from "express";

import { createDocsRouter } from "./docs.routes";
import { createHealthRouter } from "./health.routes";
import { createProxyRouter } from "./proxy.routes";
import { createSystemRouter } from "./system.routes";

import type { GatewayConfig } from "../types/gateway";

/**
 * Assemble the gateway routing stack.
 *
 * Order matters:
 *   1. Health/readiness probes are handled locally.
 *   2. Admin system monitoring is handled locally (after auth middleware).
 *   3. Docs are served locally.
 *   4. Everything else is proxied to the owning downstream service.
 */
export const createRouter = (
    config: GatewayConfig
): Router => {
    const router = Router();

    router.use(createHealthRouter(config));
    router.use(createSystemRouter(config));
    router.use(createDocsRouter(config));
    router.use(createProxyRouter(config));

    return router;
};

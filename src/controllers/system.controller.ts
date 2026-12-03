import { asyncHandler } from "../utils/async-handler";
import { getGatewayConfig } from "../config/env";
import { getSystemHealthReport } from "../services/system-monitor.service";

import type { GatewayConfig } from "../types/gateway";

export const createSystemHealthHandler = (
  config: GatewayConfig = getGatewayConfig()
) =>
  asyncHandler(async (_req, res) => {
    const report = await getSystemHealthReport(config);
    res.status(200).json({
      success: true,
      data: report,
    });
  });

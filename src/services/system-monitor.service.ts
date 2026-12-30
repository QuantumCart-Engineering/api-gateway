import { checkDownstreamHealth } from "./health.service";

import type { DownstreamHealth } from "./health.service";
import type { GatewayConfig, ServiceName } from "../types/gateway";

export type ServiceHealthStatus = "healthy" | "unhealthy" | "unknown";
export type AvailabilityStatus = "active" | "inactive" | "unknown";

export interface ObservedErrorState {
  message: string;
  since: string;
  durationMs: number;
}

export interface MonitoredService {
  name: ServiceName;
  displayName: string;
  status: ServiceHealthStatus;
  availability: AvailabilityStatus;
  configured: boolean;
  healthPath: string;
  baseUrlConfigured: boolean;
  uptimeSeconds: number | null;
  uptimeAvailable: boolean;
  lastCheckedAt: string | null;
  responseTimeMs: number | null;
  statusCode: number | null;
  recentError: ObservedErrorState | null;
  errorHistoryAvailable: boolean;
}

export interface SystemHealthOverview {
  totalServices: number;
  healthyServices: number;
  unhealthyServices: number;
  inactiveServices: number;
  unknownServices: number;
  gatewayStatus: ServiceHealthStatus;
}

export interface SystemHealthReport {
  gateway: {
    name: "api-gateway";
    displayName: "API Gateway";
    status: ServiceHealthStatus;
    availability: "active";
    uptimeSeconds: number;
    uptimeAvailable: true;
    lastCheckedAt: string;
    responseTimeMs: null;
    recentError: null;
    errorHistoryAvailable: false;
  };
  overview: SystemHealthOverview;
  services: MonitoredService[];
  downstreamChecksPerformed: boolean;
  checkedAt: string;
}

interface ErrorObservation {
  message: string;
  since: number;
}

const errorObservations = new Map<ServiceName, ErrorObservation>();

const DISPLAY_NAMES: Record<ServiceName, string> = {
  identity: "Identity Service",
  product: "Product Service",
  cart: "Cart Service",
  order: "Order Service",
  inventory: "Inventory Service",
  payment: "Payment Service",
  customer: "Customer Service",
  notification: "Notification Service",
  recommendation: "Recommendation Service",
};

const updateObservation = (
  name: ServiceName,
  health: DownstreamHealth,
  now: number
): ObservedErrorState | null => {
  if (health.status === "up") {
    errorObservations.delete(name);
    return null;
  }

  const message = health.error ?? `Downstream returned ${health.statusCode ?? "no status"}`;
  const existing = errorObservations.get(name);
  const observation =
    existing && existing.message === message
      ? existing
      : { message, since: now };

  errorObservations.set(name, observation);

  return {
    message: observation.message,
    since: new Date(observation.since).toISOString(),
    durationMs: Math.max(0, now - observation.since),
  };
};

export const getSystemHealthReport = async (
  config: GatewayConfig,
  timeoutMs = 2000
): Promise<SystemHealthReport> => {
  const checkedAt = new Date().toISOString();
  const now = Date.now();

  // Gateway is primary. If this handler is executing, gateway is healthy.
  const dependencies = await checkDownstreamHealth(config, timeoutMs);

  const services: MonitoredService[] = dependencies.map((dep) => {
    const target = config.services[dep.service];
    const recentError = updateObservation(dep.service, dep, now);
    // Health and availability are separate concepts:
    // - Any failed/unreachable check is unhealthy.
    // - Availability only reflects whether the service answered at all.
    const healthy = dep.status === "up";
    const reachable = dep.statusCode !== null;

    return {
      name: dep.service,
      displayName: DISPLAY_NAMES[dep.service],
      status: healthy ? "healthy" : "unhealthy",
      availability: reachable ? "active" : "inactive",
      configured: true,
      healthPath: target.healthPath,
      baseUrlConfigured: Boolean(target.baseUrl),
      uptimeSeconds: null,
      uptimeAvailable: false,
      lastCheckedAt: checkedAt,
      // Only a successful health check provides meaningful response metrics.
      responseTimeMs: healthy ? dep.latencyMs : null,
      statusCode: healthy ? dep.statusCode : null,
      recentError,
      errorHistoryAvailable: true,
    };
  });

  const overview: SystemHealthOverview = {
    totalServices: services.length,
    healthyServices: services.filter((s) => s.status === "healthy").length,
    unhealthyServices: services.filter((s) => s.status === "unhealthy").length,
    inactiveServices: services.filter((s) => s.availability === "inactive").length,
    unknownServices: services.filter((s) => s.status === "unknown").length,
    gatewayStatus: "healthy",
  };

  return {
    gateway: {
      name: "api-gateway",
      displayName: "API Gateway",
      status: "healthy",
      availability: "active",
      uptimeSeconds: Math.floor(process.uptime()),
      uptimeAvailable: true,
      lastCheckedAt: checkedAt,
      responseTimeMs: null,
      recentError: null,
      errorHistoryAvailable: false,
    },
    overview,
    services,
    downstreamChecksPerformed: true,
    checkedAt,
  };
};

export const resetSystemMonitorState = (): void => {
  errorObservations.clear();
};

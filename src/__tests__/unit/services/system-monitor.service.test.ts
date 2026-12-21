import { getSystemHealthReport, resetSystemMonitorState } from "../../../services/system-monitor.service";
import { createTestConfig } from "../../helpers/config";

const jsonResponse = (status: number) => ({
  ok: status >= 200 && status < 300,
  status,
});

describe("services/system-monitor", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    resetSystemMonitorState();
  });

  it("returns gateway-first report with downstream statuses and availability", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(jsonResponse(200) as Response);

    const report = await getSystemHealthReport(createTestConfig());

    expect(report.gateway.status).toBe("healthy");
    expect(report.gateway.availability).toBe("active");
    expect(report.downstreamChecksPerformed).toBe(true);
    expect(report.overview.totalServices).toBe(8);
    expect(report.overview.healthyServices).toBe(8);
    expect(report.overview.unhealthyServices).toBe(0);
    expect(report.overview.inactiveServices).toBe(0);
    expect(report.services.every((s) => s.status === "healthy")).toBe(true);
    expect(report.services.every((s) => s.availability === "active")).toBe(true);
    expect(report.services.every((s) => s.uptimeAvailable === false)).toBe(true);
    // A successful check may expose its HTTP status and latency.
    expect(report.services.every((s) => s.statusCode === 200)).toBe(true);
    expect(report.services.every((s) => typeof s.responseTimeMs === "number")).toBe(true);
    expect(report.services.find((s) => s.name === "notification")).toMatchObject({
      displayName: "Notification Service",
      status: "healthy",
      availability: "active",
      healthPath: "/health",
      statusCode: 200,
    });
  });

  it("tracks Notification Service as stopped and started across health checks", async () => {
    let notificationRunning = false;
    jest.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url !== "http://127.0.0.1:18008/health") {
        return jsonResponse(200) as Response;
      }
      if (!notificationRunning) throw new Error("connect ECONNREFUSED");
      return jsonResponse(200) as Response;
    });

    const config = createTestConfig();
    const stopped = await getSystemHealthReport(config);
    const stoppedService = stopped.services.find((s) => s.name === "notification");

    expect(stopped.overview.totalServices).toBe(8);
    expect(stopped.overview.unhealthyServices).toBe(1);
    expect(stopped.overview.inactiveServices).toBe(1);
    expect(stoppedService).toMatchObject({
      displayName: "Notification Service",
      status: "unhealthy",
      availability: "inactive",
      healthPath: "/health",
      baseUrlConfigured: true,
      responseTimeMs: null,
      statusCode: null,
    });
    expect(stoppedService?.lastCheckedAt).toBe(stopped.checkedAt);

    notificationRunning = true;
    const started = await getSystemHealthReport(config);
    const startedService = started.services.find((s) => s.name === "notification");

    expect(started.overview.healthyServices).toBe(8);
    expect(started.overview.unhealthyServices).toBe(0);
    expect(started.overview.inactiveServices).toBe(0);
    expect(startedService).toMatchObject({
      status: "healthy",
      availability: "active",
      statusCode: 200,
    });
    expect(typeof startedService?.responseTimeMs).toBe("number");
    expect(startedService?.lastCheckedAt).toBe(started.checkedAt);
  });

  it("marks failing downstream as unhealthy and tracks error observation", async () => {
    jest.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("18001")) return jsonResponse(503) as Response;
      return jsonResponse(200) as Response;
    });

    const config = createTestConfig();
    const report = await getSystemHealthReport(config);
    const identity = report.services.find((s) => s.name === "identity");

    expect(report.overview.unhealthyServices).toBe(1);
    expect(identity?.status).toBe("unhealthy");
    expect(identity?.availability).toBe("active");
    expect(identity?.recentError?.message).toMatch(/503|Downstream/);
    expect(identity?.recentError?.since).toBeDefined();
    // Failed checks must not expose response metrics.
    expect(identity?.responseTimeMs).toBeNull();
    expect(identity?.statusCode).toBeNull();
  });

  it("marks unreachable downstream unhealthy and inactive without fabricated response metrics", async () => {
    jest.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("18001")) throw new Error("fetch failed");
      return jsonResponse(200) as Response;
    });

    const report = await getSystemHealthReport(createTestConfig());
    const identity = report.services.find((s) => s.name === "identity");

    // Health and availability are independent: the check failed (unhealthy)
    // and the service never answered (inactive).
    expect(identity?.status).toBe("unhealthy");
    expect(identity?.availability).toBe("inactive");
    expect(identity?.responseTimeMs).toBeNull();
    expect(identity?.statusCode).toBeNull();
    expect(identity?.recentError?.message).toBeDefined();
    expect(identity?.lastCheckedAt).toBe(report.checkedAt);
    expect(report.overview.inactiveServices).toBe(1);
    expect(report.overview.unknownServices).toBe(0);
    expect(report.overview.unhealthyServices).toBe(1);
  });
});

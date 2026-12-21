import request from "supertest";

import { createApp } from "../../app";
import { createTestConfig } from "../helpers/config";
import { signTestToken } from "../helpers/tokens";
import { resetSystemMonitorState } from "../../services/system-monitor.service";

describe("system monitoring (integration)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    resetSystemMonitorState();
  });

  it("rejects unauthenticated requests", async () => {
    const app = createApp(createTestConfig());
    const res = await request(app).get("/api/v1/admin/system/health");
    expect(res.status).toBe(401);
  });

  it("rejects non-admin requests", async () => {
    const app = createApp(createTestConfig());
    const token = signTestToken({ role: "CUSTOMER" });
    const res = await request(app)
      .get("/api/v1/admin/system/health")
      .set("authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("returns system health report for admin", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, status: 200 } as Response);
    const app = createApp(createTestConfig());
    const token = signTestToken({ role: "ADMIN" });
    const res = await request(app)
      .get("/api/v1/admin/system/health")
      .set("authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.gateway.status).toBe("healthy");
    expect(res.body.data.overview.totalServices).toBe(8);
    expect(res.body.data.services).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "notification",
          displayName: "Notification Service",
          healthPath: "/health",
        }),
      ])
    );
    expect(res.body.data.downstreamChecksPerformed).toBe(true);
  });
});

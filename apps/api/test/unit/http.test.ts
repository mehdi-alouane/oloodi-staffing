import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app";

// These requests fail validation before reaching the database.
const app = createApp();
const shiftId = "3f9c2a7e-6b1d-4e8a-9c5f-2d7b8e4a1c06";
const assignmentId = "0db3d00d-bc84-462d-a2db-8125477e7bd5";

describe("HTTP contract", () => {
  it("rejects malformed ids with 400 VALIDATION_ERROR", async () => {
    const res = await request(app).get("/api/shifts/not-a-uuid");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects invalid JSON with 400 INVALID_JSON", async () => {
    const res = await request(app)
      .post(`/api/shifts/${shiftId}/assignments`)
      .set("Content-Type", "application/json")
      .send("{oops");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("requires workerId on worker actions", async () => {
    const res = await request(app)
      .post(`/api/shifts/${shiftId}/assignments/${assignmentId}/accept`)
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.error.issues[0].path).toEqual(["workerId"]);
  });

  it("requires a known actor to cancel", async () => {
    const res = await request(app)
      .post(`/api/shifts/${shiftId}/assignments/${assignmentId}/cancel`)
      .send({ actor: "system" });
    expect(res.status).toBe(400);
  });

  it("returns JSON 404 for unknown routes", async () => {
    const res = await request(app).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("allows the web origin via CORS", async () => {
    const res = await request(app)
      .options(`/api/shifts/${shiftId}`)
      .set("Origin", "http://localhost:3000")
      .set("Access-Control-Request-Method", "POST");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
  });
});

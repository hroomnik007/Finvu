import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import clientErrorsRouter, { clientStackFrames, describeClientError } from "./clientErrors";

describe("clientStackFrames", () => {
  it("keeps only file:line:col from Chrome and Safari frames", () => {
    const stack = [
      "TypeError: x is undefined",
      "    at render (https://finvu.pedani.eu/assets/index-AbC.js:12:345)",
      "save@https://finvu.pedani.eu/assets/Settings-x1.js:9:8",
    ].join("\n");
    expect(clientStackFrames(stack)).toEqual(["index-AbC.js:12:345", "Settings-x1.js:9:8"]);
  });
  it("returns nothing without a stack", () => {
    expect(clientStackFrames(undefined)).toEqual([]);
  });
});

describe("describeClientError", () => {
  it("redacts e-mails and quoted values in the message", () => {
    const line = describeClientError({ kind: "error", message: `Bad "Jana" a@b.sk`, page: "savings" });
    expect(line).toContain("kind=error");
    expect(line).toContain("page=savings");
    expect(line).not.toContain("Jana");
    expect(line).not.toContain("a@b.sk");
  });
});

describe("POST /api/client-errors", () => {
  const app = express();
  app.use(express.json());
  app.use("/api/client-errors", clientErrorsRouter);
  let base = "";
  let server: ReturnType<typeof app.listen>;
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise(r => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/client-errors`;
  });
  afterAll(() => new Promise<void>(r => server.close(() => r())));

  const post = (body: unknown) =>
    fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it("logs a valid report and answers 204", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await post({ kind: "render", message: "boom", stack: "at x (https://h/a.js:1:2)" });
    expect(res.status).toBe(204);
    expect(warn).toHaveBeenCalledWith("[client-error]", expect.stringContaining("a.js:1:2"));
    warn.mockRestore();
  });

  it("rejects a malformed or oversized body", async () => {
    expect((await post({ kind: "other", message: "x" })).status).toBe(400);
    expect((await post({ kind: "error", message: "x".repeat(3000) })).status).toBe(400);
  });
});

import { describe, expect, it, vi } from "vitest";
import { analytics } from "./index.js";

const ok = (body: unknown) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body)));

describe("analytics", () => {
  it("writes the lists of a query as comma-separated parameters", async () => {
    const f = ok({});
    await analytics({ fetch: f as unknown as typeof fetch }).saturation({ bbox: [139.37, 35.66, 139.42, 35.7], industry: ["7671", "7691"], catchmentM: 800 });
    expect(Object.fromEntries(new URL(String(f.mock.calls[0]?.[0])).searchParams)).toEqual({ bbox: "139.37,35.66,139.42,35.7", industry: "7671,7691", catchment_m: "800" });
  });

  it("posts the area and reads census keys in camelCase", async () => {
    const f = ok({ type: "Feature", properties: { stats: { census: { population_65_over: 10, meshes: 2 } } } });
    const res = await analytics({ fetch: f as unknown as typeof fetch }).statsPost({ center: { latitude: 35.67, longitude: 139.39 }, radius: 1000, stats: ["census"] });
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toEqual({ center: { latitude: 35.67, longitude: 139.39 }, radius: 1000, stats: ["census"] });
    expect(res.properties.stats.census?.population65Over).toBe(10);
  });
});

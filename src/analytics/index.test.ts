import { describe, expect, it, vi } from "vitest";
import { analytics } from "./index.js";

const ok = (body: unknown) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body)));

describe("analytics", () => {
  it("writes the lists of a query as comma-separated parameters", async () => {
    const f = ok({});
    await analytics({ fetch: f }).saturation({ bbox: [139.37, 35.66, 139.42, 35.7], industry: ["7671", "7691"], catchmentRadius: 800 });
    expect(Object.fromEntries(new URL(String(f.mock.calls[0]?.[0])).searchParams)).toEqual({ bbox: "139.37,35.66,139.42,35.7", industry: "7671,7691", catchment_radius: "800" });
  });

  it("posts the area and reads census keys in camelCase", async () => {
    const f = ok({ type: "Feature", properties: { stats: { census: { population_65_over: 10, meshes: 2 } } } });
    const res = await analytics({ fetch: f }).statsPost({ center: { latitude: 35.67, longitude: 139.39 }, radius: 1000, stats: ["census"] });
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toEqual({ center: { latitude: 35.67, longitude: 139.39 }, radius: 1000, stats: ["census"] });
    expect(res.properties.stats.census?.population65Over).toBe(10);
  });

  it("reads the municipality code from the stats feature properties", async () => {
    const f = ok({ type: "Feature", properties: { local_government_code: "13212", stats: {} } });
    const res = await analytics({ fetch: f }).statsPost({ localGovernmentCode: "13212" });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ local_government_code: "13212" });
    expect(res.properties.localGovernmentCode).toBe("13212");
  });

  it("posts and reads the municipality and catchment radius for saturation", async () => {
    const f = ok({ local_government_code: "132128", catchment_radius: 800 });
    const res = await analytics({ fetch: f }).saturationPost({ localGovernmentCode: "132128", industry: ["7671", "7691"], catchmentRadius: 800 });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({
      local_government_code: "132128", industry: "7671,7691", catchment_radius: 800,
    });
    expect(res.localGovernmentCode).toBe("132128");
    expect(res.catchmentRadius).toBe(800);
  });
});

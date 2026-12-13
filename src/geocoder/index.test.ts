import { describe, expect, it, vi } from "vitest";
import { geocoder } from "./index.js";

const ok = (body: unknown) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body)));

describe("geocoder", () => {
  it("writes include as one comma-separated parameter", async () => {
    const f = ok({ address: "a", results: [], source: {} });
    await geocoder({ fetch: f as unknown as typeof fetch }).forward({ address: "a", prefectureCode: "13", include: ["ids", "codes"] });
    expect(Object.fromEntries(new URL(String(f.mock.calls[0]?.[0])).searchParams)).toEqual({ address: "a", prefecture_code: "13", include: "ids,codes" });
  });

  it("reads codes with the numbers of mesh_1km in camelCase", async () => {
    const f = ok({ codes: { prefecture_code: "13", mesh_1km: "53394611" } });
    const { codes } = await geocoder({ fetch: f as unknown as typeof fetch }).reverse({ latitude: 35.68, longitude: 139.76, include: ["codes"] });
    expect(codes?.mesh1km).toBe("53394611");
  });
});

import { describe, expect, it, vi } from "vitest";
import { geocoder } from "./index.js";

const ok = (body: unknown) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body)));

describe("geocoder", () => {
  it("keeps all postal candidates and the data version", async () => {
    const f = ok({ results: [{ postal_code: "0123456", town_raw: "甲" }, { postal_code: "0123456", town_raw: "乙" }], source: { version: "v1" } });
    const { results, source } = await geocoder({ fetch: f }).postalAddresses("0123456");
    expect(new URL(String(f.mock.calls[0][0])).pathname).toBe("/v1/postal-codes/0123456");
    expect(results.map((r) => r.townRaw)).toEqual(["甲", "乙"]);
    expect(source.version).toBe("v1");
  });

  it("writes include as one comma-separated parameter", async () => {
    const f = ok({ address: "a", results: [], source: {} });
    await geocoder({ fetch: f }).forward({ address: "a", prefectureCode: "13", include: ["ids", "codes"] });
    expect(Object.fromEntries(new URL(String(f.mock.calls[0]?.[0])).searchParams)).toEqual({ address: "a", prefecture_code: "13", include: "ids,codes" });
  });

  it("filters by a six-digit code and keeps the five-digit city code in results", async () => {
    const f = ok({ results: [{ codes: { city_code: "13101" }, "candidates": 2 }] });
    const { results } = await geocoder({ fetch: f }).forward({ address: "霞が関", localGovernmentCode: "131016", include: ["codes"] });
    expect(Object.fromEntries(new URL(String(f.mock.calls[0][0])).searchParams)).toEqual({
      address: "霞が関", local_government_code: "131016", include: "codes",
    });
    expect(results[0].codes?.cityCode).toBe("13101");
    expect(results[0].candidates).toBe(2);
  });

  it("posts the same municipality filter for all addresses", async () => {
    const f = ok({ results: [] });
    const addresses = ["霞が関", "丸の内"];
    await geocoder({ fetch: f }).forwardBatch({ addresses, localGovernmentCode: "13101", include: ["codes", "ids"] });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ addresses, local_government_code: "13101", include: "codes,ids" });
  });

  it("sends the language of the address", async () => {
    const f = ok({ address: "a", results: [{ full_address: "1-3 Kioicho, Chiyoda-ku, Tokyo" }] });
    const { results } = await geocoder({ fetch: f }).forward({ address: "東京都千代田区紀尾井町1-3", language: "en" });
    expect(new URL(String(f.mock.calls[0]?.[0])).searchParams.get("language")).toBe("en");
    expect(results[0]?.fullAddress).toBe("1-3 Kioicho, Chiyoda-ku, Tokyo");
  });

  it("sends and returns the names of regrouped values unchanged", async () => {
    const values = { population_2015: 1, population2015: 2, totalYen: 3 };
    const f = vi.fn<typeof fetch>(async (_url, init) => {
      const { rows } = JSON.parse(String(init?.body));
      return Response.json({ rows: [{ local_government_code: "13101", name: "千代田区", values: rows[0].values, from: ["13101"] }], unallocated: [], source: {} });
    });
    const { rows } = await geocoder({ fetch: f }).regroup({ rows: [{ code: "13101", values }] });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ rows: [{ code: "13101", values }] });
    expect(rows).toEqual([{ localGovernmentCode: "13101", name: "千代田区", values, from: ["13101"] }]);
  });

  it("reads the nearest address distance and codes in camelCase", async () => {
    const f = ok({ address: { distance: 14 }, codes: { prefecture_code: "13", city_code: "13101", mesh_1km: "53394611" } });
    const { address, codes } = await geocoder({ fetch: f }).reverse({ latitude: 35.68, longitude: 139.76, include: ["address", "codes"] });
    expect(address?.distance).toBe(14);
    expect(codes?.cityCode).toBe("13101");
    expect(codes?.mesh1km).toBe("53394611");
  });
});

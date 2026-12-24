import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { profile, type PointProfile } from "./index.js";

const point = { latitude: 35.68, longitude: 139.77 };
const missing = { value: null, covered: true, as_of: null, source: "test" };
const basic = { point, use_district: missing, inundation: { flood: missing }, elevation: missing };
const ok = (body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body));

describe("profile points", () => {
  it("omits empty selections and returns only the default layers", async () => {
    const fetch = ok(basic);
    const api = profile({ fetch });
    const result = await api.point(point);
    await api.point({ ...point, include: [] });
    for (const [url] of fetch.mock.calls) {
      expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({ latitude: "35.68", longitude: "139.77" });
    }
    expect(result.useDistrict.value).toBeNull();
    expect(result.elevation.value).toBeNull();
    expect(Object.keys(result.inundation)).toEqual(["flood"]);
    expect(result).not.toHaveProperty("landslide");
    expect(result).not.toHaveProperty("liquefaction");
    expectTypeOf<Pick<PointProfile["inundation"], "flood">>().toMatchTypeOf<PointProfile["inundation"]>();
    expectTypeOf<Omit<PointProfile, "landslide" | "liquefaction">>().toMatchTypeOf<PointProfile>();
    expectTypeOf<null>().toMatchTypeOf<NonNullable<PointProfile["landslide"]>["value"]>();
  });

  it("sends one query parameter and retains coverage for missing values", async () => {
    const fetch = ok({ ...basic, inundation: { ...basic.inundation, pluvial_flood: missing, storm_surge: missing, tsunami: missing } });
    const result = await profile({ fetch }).point({ ...point, include: ["pluvial_flood", "storm_surge", "tsunami"] });
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.getAll("include")).toEqual(["pluvial_flood,storm_surge,tsunami"]);
    expect(result.inundation.pluvialFlood?.value).toBeNull();
    expect(result.inundation.stormSurge?.covered).toBe(true);
    expect(result.inundation.tsunami?.value).toBeNull();
  });

  it("sends one selection for 50 points in the body and keeps request options separate", async () => {
    const points = Array.from({ length: 50 }, (_, id) => ({ ...point, id }));
    const fetch = ok({ results: points.map(() => ({ ...basic, landslide: missing, liquefaction: missing })) });
    const signal = new AbortController().signal;
    const { results } = await profile({ fetch }).pointsBatch(points, { include: ["landslide", "liquefaction"], signal });
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe("https://profile.queria.io/v1/points/batch");
    expect(init?.signal).toBe(signal);
    expect(JSON.parse(String(init?.body))).toEqual({ points: points.map(() => point), include: "landslide,liquefaction" });
    expect(results).toHaveLength(50);
    const first = results[0];
    if ("error" in first) throw new Error(first.error.message);
    expect(first.landslide?.value).toBeNull();
    expect(first.liquefaction?.value).toBeNull();
  });

  it("omits include from the default batch body", async () => {
    const fetch = ok({ results: [basic] });
    await profile({ fetch }).pointsBatch([point]);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ points: [point] });
  });
});

describe("profile units", () => {
  it("reads elevation and depth bounds in meters, including each river", async () => {
    const flood = {
      depth_min: 3, depth_max: 5,
      rivers: [{ river_name: "荒川", depth_min: 0.5, depth_max: 3 }],
    };
    const body = {
      ...basic,
      elevation: { ...missing, value: { elevation: -1.61 } },
      inundation: { flood: { ...missing, value: flood } },
    };
    const api = profile({ fetch: ok(body) });
    const result = await api.point(point);
    expect(result.elevation.value?.elevation).toBe(-1.61);
    const depth = result.inundation.flood.value;
    expect(depth?.depthMin).toBe(3);
    expect(depth?.depthMax).toBe(5);
    expect(depth?.rivers?.[0]).toEqual({ riverName: "荒川", depthMin: 0.5, depthMax: 3 });
  });

  it("preserves square meters, station distance and prices for a small area", async () => {
    const indicators = {
      area: { value: 595_000 },
      nearest_station_distance: { value: 3317, percentile: { national: 80.5 } },
      residential_price_median: { value: 22600 },
      commercial_price_median: { value: 87800 },
    };
    const { indicators: result } = await profile({ fetch: ok({ indicators }) }).area("131010010");
    expectTypeOf(result.area.value).toEqualTypeOf<number | null>();
    expectTypeOf(result.nearestStationDistance?.value).toEqualTypeOf<number | null | undefined>();
    expect(result.area.value).toBe(595_000);
    expect(result.nearestStationDistance?.value).toBe(3317);
    expect(result.nearestStationDistance?.percentile?.national).toBe(80.5);
    expect(result.residentialPriceMedian?.value).toBe(22600);
    expect(result.commercialPriceMedian?.value).toBe(87800);
  });

  it("keeps zero and missing areas distinct in a municipality batch", async () => {
    const results = [283_720_000, 0, null].map((value) => ({ indicators: { area: { value } } }));
    const batch = await profile({ fetch: ok({ results }) }).areasBatch(["13101", "13102", "13103"]);
    expect(batch.results.map((r) => {
      if ("error" in r) throw new Error(r.error.message);
      expect(r.indicators.nearestStationDistance).toBeUndefined();
      return r.indicators.area.value;
    })).toEqual([283_720_000, 0, null]);
  });
});

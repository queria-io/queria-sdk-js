import { describe, expect, it, vi } from "vitest";
import { routes } from "./index.js";

const start = { latitude: 35.68, longitude: 139.77 };
const end = { latitude: 35.69, longitude: 139.77 };
const ok = (body: unknown) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json(body));

describe("routes", () => {
  it("reads grid spacing from the isochrone", async () => {
    const fetch = ok({ properties: { spacing: 30 } });
    const area = await routes({ fetch }).isochrone({ ...start, minutes: 10, walkSpeed: 80 });
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get("walk_speed")).toBe("80");
    expect(area.properties.spacing).toBe(30);
  });

  it("sends only point coordinates and reads route, leg and snap distances", async () => {
    const fetch = ok({ properties: { distance: 1200, legs: [{ distance: 1200 }], points: [{ ...start, snap_distance: 4 }, null] } });
    const points = [{ ...start, placeId: "a" }, { ...end, placeId: "b" }];
    const { properties } = await routes({ fetch }).route({ points, walkSpeed: 80 });
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ points: [start, end], walk_speed: 80 });
    expect(properties.distance).toBe(1200);
    expect(properties.legs[0].distance).toBe(1200);
    expect(properties.points[0]?.snapDistance).toBe(4);
  });

  it("reads matrix distances and omits snap distances when reusing points", async () => {
    const fetch = ok({ distance: [[null]], sources: [{ ...start, snap_distance: 0 }], targets: [null] });
    const sources = [{ ...start, snapDistance: 0 }];
    const targets = [{ ...end, snapDistance: 4 }];
    const matrix = await routes({ fetch }).matrix({ sources, targets, maxMinutes: 1 });
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ sources: [start], targets: [end], max_minutes: 1 });
    expect(matrix.distance).toEqual([[null]]);
    expect(matrix.sources[0]?.snapDistance).toBe(0);
  });
});

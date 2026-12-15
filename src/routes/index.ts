// Routes, travel time matrices and isochrones: https://routes.queria.io
import { caller, type Feature, type MultiPolygon, type Options, QueriaError, type Source } from "../core/index.js";

export type { Source };

export type Mode = "walk" | "car";

/** Walking only: `slope` false leaves hills out, `walkSpeed` is metres per minute on flat ground (40 to 120, 80 by default) */
type Walking = { slope?: boolean; walkSpeed?: number };

export type IsochroneQuery = Walking & {
  latitude: number;
  longitude: number;
  minutes: number;
  mode?: Mode;
  /** `in`: where you can arrive from within `minutes` (a trade area); `out`: where you can reach from the point. `in` by default */
  direction?: "in" | "out";
};

/** Grid spacing is in meters */
export type Isochrone = Feature<
  MultiPolygon,
  { mode: Mode; minutes: number; direction: "in" | "out"; slope?: boolean; walkSpeed?: number; spacing: number }
> & { source: Source };

export type Point = { latitude: number; longitude: number };

/** A point on the nearest road with the distance from the input in meters, or null when no road is near */
export type Snapped = (Point & { snapDistance: number }) | null;

export type MatrixBody = Walking & {
  sources: readonly Point[];
  targets: readonly Point[];
  mode?: Mode;
  /** Pairs farther than this are null */
  maxMinutes?: number;
};

export type Matrix = {
  mode: Mode;
  maxMinutes: number;
  slope?: boolean;
  walkSpeed?: number;
  /** `minutes[i][j]` is from `sources[i]` to `targets[j]` */
  minutes: (number | null)[][];
  /** Road distances in meters, indexed like `minutes` */
  distance: (number | null)[][];
  sources: Snapped[];
  targets: Snapped[];
  source: Source;
};

/** 2 to 10 points: the origin, the waypoints and the destination */
export type RouteBody = Walking & { points: readonly Point[]; mode?: Mode };

/** Total and per-leg road distances are in meters */
export type Route = Feature<
  { type: "LineString"; coordinates: [number, number][] },
  {
    mode: Mode;
    slope?: boolean;
    walkSpeed?: number;
    minutes: number;
    distance: number;
    /** `legs[i]` is from `points[i]` to `points[i + 1]` */
    legs: { minutes: number; distance: number; coordinates: number }[];
    points: Snapped[];
  }
> & { source: Source };

const coordinates = ({ latitude, longitude }: Point) => ({ latitude, longitude });

export class RoutesError extends QueriaError {}

export const routes = (options: Options = {}) => {
  const call = caller("https://routes.queria.io", RoutesError, options);
  return {
    /** The area reachable from a point within a time */
    isochrone: (q: IsochroneQuery, init?: RequestInit) => call.get<Isochrone>("/v1/isochrone", q, init),
    /** A route through two or more points */
    route: ({ points, ...options }: RouteBody, init?: RequestInit) =>
      call.post<Route>("/v1/route", { ...options, points: points.map(coordinates) }, {}, init),
    /** Travel times between origins and destinations */
    matrix: ({ sources, targets, ...options }: MatrixBody, init?: RequestInit) =>
      call.post<Matrix>("/v1/matrix", { ...options, sources: sources.map(coordinates), targets: targets.map(coordinates) }, {}, init),
  };
};

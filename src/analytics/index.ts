// Statistics of an area, computed on request: https://analytics.queria.io
import { caller, type Camel, type Feature, type MultiPolygon, type Options, type Position, QueriaError, type Source } from "../core/index.js";

export type { Source };

export type Mode = "walk" | "car";
export type Point = { latitude: number; longitude: number };
export type Stat = "census" | "facilities" | "meshes";
export type Demand = "population" | "population_under_15" | "population_15_64" | "population_65_over" | "households";

type Sex = "" | "_male" | "_female";
/** The values of the 2020 census that `census` adds up, as the API writes them. In a response they are in camelCase: `population65Over` */
export type CensusKey =
  | `population${Sex}`
  | `population_${"under_15" | "15_64" | "65_over" | "75_over" | "85_over" | "95_over"}${Sex}`
  | "foreign_population"
  | "households"
  | "general_households"
  | `households_${1 | 2 | 3 | 4 | 5 | 6}_person`
  | "households_7_over_person"
  | "nuclear_family_households"
  | "households_with_under_6"
  | "households_with_65_over"
  | "elderly_single_households"
  | "elderly_couple_households";

/** Census totals of an area, prorated by the area of each 250 m mesh it covers */
export type Census = { [K in Camel<CensusKey>]: number } & { meshes: number; source: Source };

export type Facilities = {
  facilityCount: number;
  foodCount: number;
  groceryCount: number;
  shoppingCount: number;
  medicalCount: number;
  educationCount: number;
  meshes: number;
  source: Source;
};

/** Where a mesh stands among the meshes of the country, the prefecture and the city, 0 to 100 */
export type Percentile = { national: number | null; prefecture: number | null; city: number | null };

export type MeshStat = {
  meshCode: string;
  /** The share of the mesh that the area covers, 0 to 1 */
  share: number;
  population: number | null;
  households: number | null;
  facilities: number | null;
  percentile: { population: Percentile; aged65OverRate: Percentile; facilities: Percentile };
};

export type Stats = { census?: Census; facilities?: Facilities; meshes?: MeshStat[] };

export type AreaStats = Feature<MultiPolygon, { center?: Point; radius?: number; localGovernmentCode?: string; stats: Stats }> & { source: Source };

export type StatsQuery = Point & { radius: number; stats?: readonly Stat[] };

type Polygon = { type: "Polygon"; coordinates: Position[][] };
export type Geometry = Polygon | MultiPolygon;
/** A polygon, a circle or a municipality identified by a 5- or 6-digit code. An isochrone of routes can be passed as `area` */
export type Area = { area: Geometry | { type: "Feature"; geometry: Geometry } } | { center: Point; radius: number } | { localGovernmentCode: string };

export type StatsPoint = Point & { id?: string };

export type IsochroneArea = { mode?: Mode; minutes: number; direction?: "in" | "out"; slope?: boolean; walkSpeed?: number };

/** Up to 20 points, each with a circle of `radius` or an isochrone */
export type PointsArea = { points: readonly StatsPoint[]; geometry?: boolean } & ({ radius: number } | { isochrone: IsochroneArea });

export type StatsBody = { stats?: readonly Stat[] } & (Area | PointsArea);

export type PointsStats = {
  type: "FeatureCollection";
  features: Feature<MultiPolygon | null, { id?: string; center: Point; stats: Stats }>[];
  radius?: number;
  isochrone?: Required<IsochroneArea>;
  source: Source;
  /** With an isochrone: the route tiles it was computed from */
  routingSource?: Source;
};

export type ThresholdQuery = Point & {
  /** The census value to reach; `population` by default */
  target?: CensusKey;
  value: number;
  /** `walk` and `car` look for minutes of an isochrone, `circle` for a radius; `walk` by default */
  mode?: Mode | "circle";
  direction?: "in" | "out";
  slope?: boolean;
  walkSpeed?: number;
  /** What to return besides `census` */
  stats?: readonly Exclude<Stat, "census">[];
};

export type Threshold = Feature<
  MultiPolygon,
  {
    mode: Mode | "circle";
    target: CensusKey;
    value: number;
    /** False when the limit was reached first: `minutes` or `radius` is then the limit */
    reached: boolean;
    minutes?: number;
    radius?: number;
    direction?: "in" | "out";
    slope?: boolean;
    walkSpeed?: number;
    stats: Stats;
  }
> & { source: Source; routingSource?: Source };

type Ranking = {
  /** Industry codes joined by commas make one competitor: 2-digit (middle) or 4-digit (detail) codes of the Japan Standard Industrial Classification, up to 10 */
  industry: readonly string[];
  /** Metres from a mesh centre that customers come from, 250 to 3,000; 1,000 by default */
  catchmentRadius?: number;
  demand?: Demand;
  /** Meshes with less demand are left out; 500 by default */
  minDemand?: number;
  limit?: number;
};

/** A circle (`latitude`, `longitude`, `radius` 250 to 5,000, 2,000 by default) or `bbox` [west, south, east, north], not both */
export type SaturationQuery = Ranking & { latitude?: number; longitude?: number; radius?: number; bbox?: readonly number[] };
export type SaturationBody = Omit<Ranking, "limit"> & { limit?: number } & (Area | { points: readonly StatsPoint[] });

type Values = { demand: number; stores: number; perStore: number | null; perStoreAfterEntry: number; nationalRatio: number | null };
export type SaturationMesh = Values & { rank: number; meshCode: string; latitude: number; longitude: number };

type Basis = {
  industries: { code: string; name: string }[];
  demand: Demand;
  catchmentRadius: number;
  minDemand: number;
  national: { demand: number; stores: number; perStore: number | null };
  source: Source;
};

/** The meshes with the fewest shops for their demand first */
export type Saturation = Basis & {
  center?: Point;
  radius?: number;
  localGovernmentCode?: string;
  bbox?: [number, number, number, number];
  /** Meshes with `minDemand` or more; `meshes` has the first `limit` */
  total: number;
  meshes: SaturationMesh[];
};

export type PointsSaturation = Basis & {
  type: "FeatureCollection";
  features: Feature<{ type: "Point"; coordinates: Position }, { id?: string } & Values & { rank: number | null }>[];
};

export type Industries = { industries: { code: string; name: string; level: "middle" | "detail"; stores: number }[]; source: Source };

export class AnalyticsError extends QueriaError {}

const joined = <Q extends { stats?: readonly string[]; industry?: readonly string[]; bbox?: readonly number[] }>(q: Q) => ({
  ...q,
  stats: q.stats?.join(","),
  industry: q.industry?.join(","),
  bbox: q.bbox?.join(","),
});

export const analytics = (options: Options = {}) => {
  const call = caller("https://analytics.queria.io", AnalyticsError, options);
  return {
    /** Population, households and facilities in a circle */
    stats: (q: StatsQuery, init?: RequestInit) => call.get<AreaStats>("/v1/stats", joined(q), init),
    /** The same for a polygon, a city, or for each of up to 20 points with a circle or an isochrone */
    statsPost: <B extends StatsBody>(body: B, init?: RequestInit) =>
      call.post<B extends { points: unknown } ? PointsStats : AreaStats>("/v1/stats", body, {}, init),
    /** The smallest isochrone or circle around a point that reaches a census value */
    threshold: (q: ThresholdQuery, init?: RequestInit) => call.get<Threshold>("/v1/threshold", joined(q), init),
    /** People per shop for each 250 m mesh if one more shop opens, in a circle or a map view */
    saturation: (q: SaturationQuery, init?: RequestInit) => call.get<Saturation>("/v1/saturation", joined(q), init),
    /** The same for a polygon or a city, or at each of up to 4,000 points */
    saturationPost: <B extends SaturationBody>(body: B, init?: RequestInit) =>
      call.post<B extends { points: unknown } ? PointsSaturation : Saturation>("/v1/saturation", joined(body), {}, init),
    /** The industries that `saturation` takes */
    industries: (init?: RequestInit) => call.get<Industries>("/v1/industries", {}, init),
  };
};

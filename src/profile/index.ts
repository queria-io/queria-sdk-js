// What is known about a point or an area: https://profile.queria.io
import { caller, type Camel, type Options, QueriaError, segment, type Source } from "../core/index.js";

export type { Source };

export type Point = { latitude: number; longitude: number };

export type PointInclude = "pluvial_flood" | "storm_surge" | "tsunami" | "landslide" | "liquefaction";
export type PointOptions = { include?: readonly PointInclude[] };
export type PointQuery = Point & PointOptions;

export type Percentile = { national: number | null; prefecture: number | null; city: number | null };

/** An indicator with the period it is of and the table it is from */
export type Indicator<T = unknown> = {
  value: T;
  asOf: string | null;
  /** `<dataset>.<schema>.<table>` */
  source: string;
  /** Small areas only, for some indicators: where the value stands, 0 to 100 */
  percentile?: Percentile;
};

/** Indicators by name, in camelCase (`censusPopulation`); cities and small areas have different ones */
export type Indicators = { [name: string]: Indicator };

export type AreaIndicators = Indicators & {
  /** Municipality or small area in square meters */
  area: Indicator<number | null>;
  /** Small areas only, in meters */
  nearestStationDistance?: Indicator<number | null>;
  /** Small areas only, in yen per square meter */
  residentialPriceMedian?: Indicator<number | null>;
  /** Small areas only, in yen per square meter */
  commercialPriceMedian?: Indicator<number | null>;
};

export type Area = {
  area: {
    code: string;
    level: "city" | "ward" | "town_village" | "small_area";
    name: string;
    localGovernmentCode: string | null;
    prefectureCode: string;
    parentCode: string | null;
  };
  indicators: AreaIndicators;
  source: Source;
};

export type Company = {
  company: {
    legalEntityNumber: string;
    name: string;
    kind: string | null;
    prefectureCode: string | null;
    cityCode: string | null;
    localGovernmentCode: string | null;
    cityName: string | null;
    assignmentDate: string | null;
  };
  indicators: Indicators;
  source: Source;
};

export type Failure = { code: string; error: { code: string; message: string } };

/**
 * What a layer says about a point. `covered` is true inside the data's range, false outside it
 * (the layer has no data there) and null when that cannot be told; `value` is null outside any zone
 */
export type Item<T> = { value: T; covered: boolean | null; asOf: string | null; source: string };

/** Inundation depth bounds in meters, including per-river values */
type Depth = { depthLabel: string | null; depthMin: number | null; depthMax: number | null };
/** The deepest zone. For `flood`, also the depth by river */
type Inundation = Depth & { rivers?: (Depth & { riverName: string | null })[] };

export type PointProfile = {
  point: Point;
  useDistrict: Item<{
    useDistrict: string | null;
    useDistrictCode: number | null;
    floorAreaRatio: number | null;
    buildingCoverageRatio: number | null;
  } | null>;
  inundation: {
    flood: Item<Inundation | null>;
    pluvialFlood?: Item<Inundation | null>;
    stormSurge?: Item<Inundation | null>;
    tsunami?: Item<Inundation | null>;
  };
  landslide?: Item<{ phenomenon: string | null; zoneType: string | null; isDesignated: boolean | null; zoneName: string | null }[] | null>;
  liquefaction?: Item<{ meshCode: string | null; landform: string | null; liquefactionLevel: number | null; liquefactionNote: string | null } | null>;
  /** Elevation in meters */
  elevation: Item<{ elevation: number } | null>;
  source: Source;
};

/** An error in place of one result of a batch; `point` is what was passed when it could not be read */
export type PointFailure = { point: unknown; error: { code: string; message: string } };

/** The values of a period, as the dataset names them. In a response they are in camelCase: `costOfSales` */
export type FinancialItem =
  | "revenue"
  | "cost_of_sales"
  | "gross_profit"
  | "sga_expenses"
  | "operating_income"
  | "ordinary_income"
  | "profit_before_tax"
  | "net_income"
  | "total_assets"
  | "current_assets"
  | "total_liabilities"
  | "current_liabilities"
  | "net_assets"
  | "owners_equity"
  | "cash_and_equivalents"
  | "operating_cash_flow"
  | "investing_cash_flow"
  | "financing_cash_flow"
  | "capital_expenditure"
  | "depreciation"
  | "research_and_development_expenses"
  | "number_of_employees"
  | "total_issued_shares"
  | "basic_eps"
  | "bps"
  | "dividend_per_share"
  | "operating_margin"
  | "roe"
  | "roa"
  | "equity_ratio"
  | "revenue_growth";

export type Financials = {
  company: { id: string; country: "JP" | "US"; name: string };
  asOf: string | null;
  /** Oldest first */
  periods: {
    fiscalYear: number | null;
    periodStart: string | null;
    periodEnd: string;
    disclosedAt: string;
    isAmendment: boolean;
    accountingStandard: string | null;
    isConsolidated: boolean | null;
    currency: string | null;
    /** An item the country's table lacks is null */
    values: Record<Camel<FinancialItem>, unknown>;
    document: { id: string; url: string | null };
  }[];
  source: Source;
};

export type FinancialsQuery = {
  /** `JP` by default; the ID is a legal entity number for `JP` and a CIK for `US` */
  country?: "JP" | "US";
  /** Values as published by then: a date (end of that day in the country's time) or a date and time with a zone */
  asOf?: string;
};

export class ProfileError extends QueriaError {}

const coordinates = ({ latitude, longitude }: Point) => ({ latitude, longitude });
const groups = (include?: readonly PointInclude[]) => include?.length ? include.join(",") : undefined;

export const profile = (options: Options = {}) => {
  const call = caller("https://profile.queria.io", ProfileError, options);
  return {
    /** Zoning, flood and elevation, plus any hazards selected with `include` */
    point: (q: PointQuery, init?: RequestInit) =>
      call.get<PointProfile>("/v1/points", { ...coordinates(q), include: groups(q.include) }, init),
    /** Up to 50 points in input order. The same hazard groups apply to every point. */
    pointsBatch: (points: readonly Point[], { include, ...init }: PointOptions & RequestInit = {}) =>
      call.post<{ results: (PointProfile | PointFailure)[] }>(
        "/v1/points/batch", { points: points.map(coordinates), include: groups(include) }, {}, init,
      ),
    /** Indicators of an area by its code: a city (5 or 6 digits) or a small area (9 or 11 digits) */
    area: (code: string, init?: RequestInit) => call.get<Area>(`/v1/areas/${segment(code)}`, {}, init),
    /** Up to 100 areas, in the same order; a code with no area gives a `Failure` */
    areasBatch: (codes: readonly string[], init?: RequestInit) =>
      call.post<{ results: ((Area & { code: string }) | Failure)[] }>("/v1/areas/batch", { codes }, {}, init),
    /** Indicators of a company by its legal entity number */
    company: (legalEntityNumber: string, init?: RequestInit) => call.get<Company>(`/v1/companies/${segment(legalEntityNumber)}`, {}, init),
    /** Up to 100 companies, in the same order; a number with no company gives a `Failure` */
    companiesBatch: (legalEntityNumbers: readonly string[], init?: RequestInit) =>
      call.post<{ results: ((Company & { code: string }) | Failure)[] }>("/v1/companies/batch", { codes: legalEntityNumbers }, {}, init),
    /** Financials of a company as published by a time, by fiscal period */
    financials: (id: string, q: FinancialsQuery = {}, init?: RequestInit) =>
      call.get<Financials>(`/v1/companies/${segment(id)}/financials`, q, init),
  };
};

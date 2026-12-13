// Amounts converted between periods with price indices: https://deflator.queria.io
import { caller, type Options, QueriaError, segment, type Source } from "../core/index.js";

export type { Source };

export type Frequency = "year" | "fiscal_year" | "quarter" | "month";

export type Series = { id: string; name: string; /** For example `2020年=100` */ base: string; sourceUrl: string };
export type Area = { code: string; name: string };
export type IndexPoint = { period: string; value: number };

type Selection = {
  /** `cpi` by default; `/v1/series` lists them */
  series?: string;
  /** `00000` (Japan) by default, or a city's 5-digit code; only the consumer price index has cities */
  area?: string;
};

/** Periods are written as `2020`, `FY2020`, `2020Q1` or `2020-01` */
export type ConvertQuery = Selection & { amount: number; from: string; /** The latest period of the kind of `from` by default */ to?: string };

export type Conversion = {
  amount: number;
  result: number;
  /** The index of `to` over the index of `from` */
  ratio: number;
  from: IndexPoint;
  to: IndexPoint;
  series: Series;
  area: Area;
  source: Source;
};

export type SeriesList = {
  series: (Series & { areas: (Area & { periods: Partial<Record<"year" | "fiscalYear" | "quarter" | "month", { first: string; last: string }>> })[] })[];
  source: Source;
};

export type IndexResponse = { series: Series; area: Area; frequency: Frequency; values: IndexPoint[]; source: Source };

export class DeflatorError extends QueriaError {}

export const deflator = (options: Options = {}) => {
  const call = caller("https://deflator.queria.io", DeflatorError, options);
  return {
    /** The price index series and their areas */
    series: (q: Selection = {}, init?: RequestInit) => call.get<SeriesList>("/v1/series", q, init),
    /** An amount at the prices of another period */
    convert: (q: ConvertQuery, init?: RequestInit) => call.get<Conversion>("/v1/convert", q, init),
    /** The values of a series, oldest first; `year` by default */
    index: (q: Selection & { frequency?: Frequency } = {}, init?: RequestInit) => call.get<IndexResponse>("/v1/index", q, init),
  };
};

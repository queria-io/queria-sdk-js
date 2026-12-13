// Economic effects from input-output tables: https://economic-impact.queria.io
import { caller, type Options, QueriaError, segment, type Source } from "../core/index.js";

/** `attribution` is a list of lines here */
export type TableSource = Source<string[]>;

export type Kind = "national" | "linked" | "extended";

export type Table = {
  tableId: string;
  kind: Kind;
  /** The three years of a linked table, or the base year of an extended one; null for a national table */
  series: string | null;
  year: number;
  price: "nominal" | "real";
  /** The price year of a real table */
  realBaseYear: number | null;
  classification: string;
  sectorCount: number;
  title: string;
  sourceUrl: string | null;
};

export type Sector = {
  /** Differs by table */
  code: string;
  name: string;
  importCoefficient: number;
  valueAddedRatio: number;
  /** Null for old tables */
  compensationRatio: number | null;
  /** The share of private consumption; null for old tables */
  householdConsumptionShare: number | null;
};

export type ImpactBody = {
  tableId: string;
  /** Final demand by sector at producer prices, 1 to 500 sectors */
  demand: readonly { sector: string; amount: number }[];
  /** The share of the compensation that is spent, 0 to 1; without it the second indirect effect is null */
  consumptionRate?: number;
  /** Treats all demand as produced at home, without the import coefficient */
  domestic?: boolean;
};

/** The increase in output, in the unit of `amount` */
export type Effect = { output: number; valueAdded: number; /** Null when the table has no compensation ratio */ compensation: number | null };

export type Impact = {
  table: Table;
  demand: number;
  direct: Effect;
  firstIndirect: Effect;
  secondIndirect: Effect | null;
  total: Effect;
  /** The total output over the demand */
  multiplier: number | null;
  sectors: { code: string; name: string; direct: number; firstIndirect: number; secondIndirect: number | null; total: number }[];
  source: TableSource;
};

export class EconomicImpactError extends QueriaError {}

export const economicImpact = (options: Options = {}) => {
  const call = caller("https://economic-impact.queria.io", EconomicImpactError, options);
  return {
    /** The input-output tables */
    tables: (q: { kind?: Kind; year?: number } = {}, init?: RequestInit) => call.get<{ tables: Table[]; source: TableSource }>("/v1/tables", q, init),
    /** A table's sectors */
    table: (tableId: string, init?: RequestInit) =>
      call.get<{ table: Table; sectors: Sector[]; source: TableSource }>(`/v1/tables/${segment(tableId)}`, {}, init),
    /** The effects of a final demand */
    impact: (body: ImpactBody, init?: RequestInit) => call.post<Impact>("/v1/impact", body, {}, init),
  };
};

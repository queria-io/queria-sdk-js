// Economic effects from input-output tables: https://economic-impact.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class EconomicImpactError extends QueriaError {}

export const economicImpact = (options: Options = {}) => {
  const call = caller("https://economic-impact.queria.io", EconomicImpactError, options);
  return {
    /** The input-output tables */
    tables: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/tables", query, init),
    /** A table's sectors */
    table: <T = Json>(tableId: string, query: Query = {}, init?: RequestInit) => call.get<T>(`/v1/tables/${segment(tableId)}`, query, init),
    /** The effects of a final demand */
    impact: <T = Json>(body: unknown, init?: RequestInit) => call.post<T>("/v1/impact", body, {}, init),
  };
};

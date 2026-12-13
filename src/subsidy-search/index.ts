// Subsidies a company can apply for: https://subsidy-search.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class SubsidySearchError extends QueriaError {}

export const subsidySearch = (options: Options = {}) => {
  const call = caller("https://subsidy-search.queria.io", SubsidySearchError, options);
  return {
    /** Subsidies that fit a company */
    subsidies: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/subsidies", query, init),
  };
};

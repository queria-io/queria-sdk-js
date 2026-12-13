// Amounts converted between periods with price indices: https://deflator.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class DeflatorError extends QueriaError {}

export const deflator = (options: Options = {}) => {
  const call = caller("https://deflator.queria.io", DeflatorError, options);
  return {
    /** The price index series and their areas */
    series: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/series", query, init),
    /** An amount at the prices of another period */
    convert: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/convert", query, init),
    /** The values of a series */
    index: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/index", query, init),
  };
};

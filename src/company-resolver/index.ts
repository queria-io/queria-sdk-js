// Company names and addresses to corporate numbers, and back: https://company-resolver.queria.io
import { caller, type Json, type Options, type Query, QueriaError, segment } from "../core/index.js";

export class CompanyResolverError extends QueriaError {}

export const companyResolver = (options: Options = {}) => {
  const call = caller("https://company-resolver.queria.io", CompanyResolverError, options);
  return {
    /** Companies whose name starts with the input */
    autocomplete: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/autocomplete", query, init),
    /** A name and address to candidate corporate numbers */
    forward: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/forward", query, init),
    /** Many names in one call */
    forwardBatch: <T = Json>(body: unknown, init?: RequestInit) => call.post<T>("/v1/forward/batch", body, {}, init),
    /** A corporate number to the company's name, address and invoice registration */
    reverse: <T = Json>(query: Query = {}, init?: RequestInit) => call.get<T>("/v1/reverse", query, init),
    /** A securities code to its company */
    security: <T = Json>(code: string, query: Query = {}, init?: RequestInit) => call.get<T>(`/v1/securities/${segment(code)}`, query, init),
  };
};

// Subsidies a company can apply for: https://subsidies.queria.io
import { caller, type Options, QueriaError, type Source } from "../core/index.js";

export type { Source };

export type SubsidiesQuery = {
  /** Gives the location and the number of employees; the other fields take precedence */
  legalEntityNumber?: string;
  /** Prefecture code, 2 digits from 01 to 47 */
  prefectureCode?: string;
  /** City name without the prefecture (つくば市) */
  city?: string;
  /** A letter from A to T: the division of the Japan Standard Industrial Classification */
  industry?: string;
  employees?: number;
  /** The name of a use purpose of Jグランツ */
  purpose?: string;
  /** `open` by default */
  status?: "open" | "upcoming" | "all";
  /** 1 to 20; 10 by default */
  limit?: number;
};

/** `match`, or `unknown` when the company's value or the condition of the subsidy is not known; non-matching subsidies are not returned */
type Judgement = "match" | "unknown";

export type SubsidyRound = {
  subsidyId: string;
  roundId: string;
  title: string;
  /** As the source writes it */
  subsidyRate: string | null;
  /** In yen; 0 is no limit or not written */
  subsidyMaxLimit: number | null;
  acceptanceStartAt: string | null;
  acceptanceEndAt: string | null;
  municipalityName: string | null;
  usePurposes: string[];
  /** The page of Jグランツ; read the guidelines there before applying */
  portalUrl: string;
  conditions: { area: Judgement; industry: Judgement; employees: Judgement };
};

export type SubsidiesResponse = {
  applicant: { prefectureCode: string | null; cityName: string | null; industryCode: string | null; employees: number | null };
  /** The company of `legalEntityNumber`, or null */
  company: {
    legalEntityNumber: string;
    name: string;
    prefectureCode: string | null;
    cityName: string | null;
    employees: number | null;
    /** For reference only: the classification differs by source */
    industry: string | null;
    source: Source;
  } | null;
  /** Rounds that fit, before `limit` */
  total: number;
  /** By the closest end of acceptance */
  results: SubsidyRound[];
  source: Source;
};

export class SubsidiesError extends QueriaError {}

export const subsidies = (options: Options = {}) => {
  const call = caller("https://subsidies.queria.io", SubsidiesError, options);
  return {
    /** Subsidies that fit a company */
    subsidies: (q: SubsidiesQuery = {}, init?: RequestInit) => call.get<SubsidiesResponse>("/v1/subsidies", q, init),
  };
};

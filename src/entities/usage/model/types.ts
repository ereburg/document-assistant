export type UsageBreakdown = {
  key: string;
  costRub: number;
  requests: number;
  tokens: number;
};

export type UsageDay = {
  day: string;
  costRub: number;
  requests: number;
  tokens: number;
};

export type UsageSummary = {
  today: number;
  total: number;
  limit: number;
  days: number;
  periodCost: number;
  periodRequests: number;
  byProvider: UsageBreakdown[];
  byKind: UsageBreakdown[];
  byDay: UsageDay[];
};

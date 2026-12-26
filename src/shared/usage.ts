// Plan usage, as the hub reports it and the page shows it.

export type UsageWindow = {
  /** 0–100. */
  usedPercentage: number;
  /** Epoch ms; 0 if unknown. */
  resetsAt: number;
};

/** A weekly cap on one model, such as Fable or Opus. */
export type ModelWindow = UsageWindow & {
  /** The server's label for the model, e.g. "Fable". */
  model: string;
};

export type Usage = {
  /** The Claude login: "max", "pro"… and its email. */
  plan: string | null;
  email: string | null;
  /** The rolling 5-hour window ("session" in /usage). */
  session: UsageWindow | null;
  week: UsageWindow | null;
  /** Per-model weekly caps; missing in caches written before they existed. */
  models?: ModelWindow[];
  /** Epoch ms of the fetch. */
  updatedAt: number;
};

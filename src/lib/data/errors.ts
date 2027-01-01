export type DataErrorCode = "not_found" | "conflict" | "forbidden" | "invalid";

/** A business-rule failure the caller maps to an HTTP status or tool error. */
export class DataError extends Error {
  constructor(
    public readonly code: DataErrorCode,
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = "DataError";
  }
}

export const isDataError = (err: unknown): err is DataError => err instanceof DataError;

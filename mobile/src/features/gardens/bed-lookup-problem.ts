import { ApiError, errorMessage } from "@/lib/api";

// The words for a bed code that couldn't be opened. They're the same whether the bed is gone or the
// person can't see it, so private beds aren't revealed.
export function bedLookupProblem(error: unknown) {
  const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400);
  return notFound
    ? "We couldn't find this bed, or you don't have access to it."
    : errorMessage(error);
}

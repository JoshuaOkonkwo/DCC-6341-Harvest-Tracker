import type { ZodError } from "zod";

// Builds a 400 error whose message names each invalid field, for example:
// "Invalid organization details: name: Too small...; organizationType: Invalid option..."
export function validationError(summary: string, error: ZodError) {
  const details = error.issues.map((issue) => {
    const field = issue.path.map(String).join(".");
    return field ? `${field}: ${issue.message}` : issue.message;
  });
  return Object.assign(new Error(`${summary}: ${details.join("; ")}`), { status: 400 });
}

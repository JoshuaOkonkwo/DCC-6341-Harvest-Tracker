import type { z, ZodError } from "zod";

// Builds a 400 error whose message names each invalid field, for example:
// "Invalid organization details: name: Too small...; organizationType: Invalid option..."
export function validationError(summary: string, error: ZodError) {
  const details = error.issues.map((issue) => {
    const field = issue.path.map(String).join(".");
    return field ? `${field}: ${issue.message}` : issue.message;
  });
  return Object.assign(new Error(`${summary}: ${details.join("; ")}`), { status: 400 });
}

// For PATCH bodies, where every field is optional: an empty body changes nothing, so it's refused.
export function requireSomeField<T extends z.ZodObject>(schema: T) {
  return schema.refine((body) => Object.keys(body).length > 0, {
    message: "Provide at least one field to change",
  });
}

import { z } from "zod";

// How names and descriptions of gardens and garden beds are written; a planting's crop name follows
// the same name rule. Organizations allow the same description but a shorter name (see
// routes/organizations.ts).
export const nameField = z.string().trim().min(1).max(100);
export const descriptionField = z.string().trim().max(500);

import { z } from "zod";

// How names and descriptions of gardens and garden beds are written. Organizations follow the same
// rules, which routes/organizations.ts writes out inline.
export const nameField = z.string().trim().min(1).max(100);
export const descriptionField = z.string().trim().max(500);

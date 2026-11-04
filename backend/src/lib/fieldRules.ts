import { z } from "zod";
import { MAX_GRID_SIZE } from "./gardenGrid.js";

// How names and descriptions of gardens and garden beds are written; a planting's crop name follows
// the same name rule. Organizations allow the same description but a shorter name (see
// routes/organizations.ts).
export const nameField = z.string().trim().min(1).max(100);
export const descriptionField = z.string().trim().max(500);

// How many rows or columns a garden's grid has.
export const gridSizeField = z.int().min(1).max(MAX_GRID_SIZE);

// A row or column of the grid, counted from 1. Whether it fits the garden's grid is checked against
// the garden, not here.
export const gridPositionField = z.int().min(1);

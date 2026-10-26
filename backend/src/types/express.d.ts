// Set by requireAuth (src/middleware/requireAuth.ts) on every authenticated request.
declare global {
  namespace Express {
    interface Request {
      user?: { id: string };
    }
  }
}

export {};

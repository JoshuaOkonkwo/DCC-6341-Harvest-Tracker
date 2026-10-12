import type { ErrorRequestHandler } from "express";

// Express only treats middleware as an error handler when it takes all four arguments,
// so _next has to stay even though it's unused.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = typeof err.status === "number" ? err.status : 500;

  if (status >= 500) {
    console.error(err);
  }

  res.status(status).json({
    error: status >= 500 ? "Internal server error" : err.message,
  });
};

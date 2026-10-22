import cors from "cors";
import express from "express";
import helmet from "helmet";

import { errorHandler } from "./middleware/errorHandler.js";
import { notFound } from "./middleware/notFound.js";
import { authenticate } from "./middleware/authenticate.js";

import meRouter from "./routes/me.js";
import healthRouter from "./routes/health.js";

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use("/health", healthRouter);

app.use(
    "/api/v1/me",
    authenticate,
    meRouter
);

app.use(notFound);
app.use(errorHandler);

export default app;

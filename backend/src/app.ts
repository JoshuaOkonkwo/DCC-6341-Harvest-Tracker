import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFound } from "./middleware/notFound.js";
import gardenBedsRouter from "./routes/gardenBeds.js";
import gardensRouter from "./routes/gardens.js";
import healthRouter from "./routes/health.js";
import organizationAccessRouter from "./routes/organizationAccess.js";
import organizationsRouter from "./routes/organizations.js";

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use("/health", healthRouter);
// TODO: put the auth middleware in front of these routes once it lands.
app.use("/api/v1/organizations", organizationsRouter);
app.use("/api/v1", organizationAccessRouter);
app.use("/api/v1/gardens", gardensRouter);
app.use("/api/v1/garden-beds", gardenBedsRouter);

app.use(notFound);
app.use(errorHandler);

export default app;

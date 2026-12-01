import cors from "cors";
import express from "express";
import helmet from "helmet";

import { errorHandler } from "./middleware/errorHandler.js";
import { notFound } from "./middleware/notFound.js";
import { requireAuth } from "./middleware/requireAuth.js";
import activitySubmissionsRouter from "./routes/activitySubmissions.js";
import classroomActivitiesRouter from "./routes/classroomActivities.js";
import classroomsRouter from "./routes/classrooms.js";
import gardenBedsRouter from "./routes/gardenBeds.js";
import gardensRouter from "./routes/gardens.js";
import growthObservationsRouter from "./routes/growthObservations.js";
import harvestsRouter from "./routes/harvests.js";
import healthRouter from "./routes/health.js";
import meRouter from "./routes/me.js";
import dashboardRouter from "./routes/dashboard.js";
import discussionsRouter from "./routes/discussions.js";
import milestonesRouter from "./routes/milestones.js";
import organizationAccessRouter from "./routes/organizationAccess.js";
import organizationsRouter from "./routes/organizations.js";
import photosRouter from "./routes/photos.js";
import plantingsRouter from "./routes/plantings.js";

import statisticsRouter from "./routes/statistics.js";
import harvestReportsRouter from "./routes/harvestReports.js";

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use("/health", healthRouter);

// Every /api/v1 route below this line requires a valid access token. A route that must be
// public is registered above it, deliberately, and listed in docs/api.md.
app.use("/api/v1", requireAuth);

app.use("/api/v1/me", meRouter);
app.use("/api/v1/statistics", statisticsRouter);
app.use("/api/v1/reports", harvestReportsRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/organizations", organizationsRouter);
app.use("/api/v1", organizationAccessRouter);
app.use("/api/v1", classroomsRouter);
app.use("/api/v1", classroomActivitiesRouter);
app.use("/api/v1", activitySubmissionsRouter);
app.use("/api/v1", discussionsRouter);
app.use("/api/v1/gardens", gardensRouter);
app.use("/api/v1/garden-beds", gardenBedsRouter);
app.use("/api/v1", photosRouter);
app.use("/api/v1", plantingsRouter);
app.use("/api/v1", growthObservationsRouter);
app.use("/api/v1", harvestsRouter);
app.use("/api/v1", milestonesRouter);

app.use(notFound);
app.use(errorHandler);

export default app;

import { timingSafeEqual } from "node:crypto";
import express from "express";
import "dotenv/config";

import apiRouter from "./api.js";

const app = express();
const port = Number(process.env.PORT) || 8000;

app.use(express.json({ limit: "1mb" }));

app.get("/", (_request, response) => {
  response.json({ message: "Orvella API server is running." });
});

function requireServiceToken(request, response, next) {
  const expected = process.env.ORVELLA_API_TOKEN;
  const provided = request.get("x-orvella-api-token");

  if (!expected) {
    return response
      .status(503)
      .json({ error: "Backend API token is not configured." });
  }

  if (!provided) {
    return response.status(401).json({ error: "Backend API authentication required." });
  }

  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  if (
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    return response.status(401).json({ error: "Backend API authentication failed." });
  }

  return next();
}

app.use("/api", requireServiceToken, apiRouter);

app.use((error, _request, response, _next) => {
  console.error("Backend API request failed.", error);
  const status =
    Number.isInteger(error.statusCode) && error.statusCode >= 400
      ? error.statusCode
      : 500;
  response.status(status).json({
    error:
      status === 503
        ? error.message
        : "The backend could not complete this request.",
  });
});

app.listen(port, () => {
  console.log(`Orvella API server listening on port ${port}.`);
});

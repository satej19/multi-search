import express from "express";
import process from "node:process";

const app = express();

const healthCheck = (_request: express.Request, response: express.Response) => {
  response.status(200).json({ status: "ok" });
};

app.get("/health", healthCheck);
app.get("/health/live", healthCheck);
app.get("/health/ready", healthCheck);

const port = Number(process.env.PORT ?? 3001);

app.listen(port, () => {
  console.log(`API server listening on port ${port}`);
});

import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { startBot, getBotStats } from "./bot";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  startBot();

  app.get("/api/bot/status", (_req, res) => {
    const stats = getBotStats();
    res.json(stats);
  });

  return httpServer;
}

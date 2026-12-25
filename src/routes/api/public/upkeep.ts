import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { hasDatabase } from "@/lib/db.server";
import { dailyUpkeep } from "@/lib/subscribers.server";

/**
 * The daily job of the VPS (cron, 03:30): account repairs and deleting ended cards for every
 * network. Only the caller holding UPKEEP_TOKEN (root's `karty-upkeep`) may run it.
 */
export const Route = createFileRoute("/api/public/upkeep")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env["UPKEEP_TOKEN"] ?? "";
        const sent = Buffer.from((request.headers.get("authorization") ?? "").replace(/^Bearer /, ""));
        const expected = Buffer.from(token);
        if (token.length < 24 || sent.length !== expected.length || !timingSafeEqual(sent, expected)) {
          return new Response("Unauthorized", { status: 401 });
        }
        if (!hasDatabase()) return new Response("No database", { status: 503 });
        await dailyUpkeep();
        return Response.json({ ok: true });
      },
    },
  },
});

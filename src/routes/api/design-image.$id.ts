import { createFileRoute } from "@tanstack/react-router";
import { hasDatabase } from "@/lib/db.server";
import { readDesignImage } from "@/lib/designs.server";

const missing = () => new Response("Not found", { status: 404 });

/** The background picture of a card design, for the signed-in owner of that design only. */
export const Route = createFileRoute("/api/design-image/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const id = Number(params.id);
        if (!hasDatabase() || !Number.isInteger(id) || id <= 0) return missing();
        const image = await readDesignImage(id);
        if (!image) return missing();
        return new Response(image.bytes, {
          headers: {
            "Content-Type": image.type,
            // The address carries the time of the last save, so a saved picture never changes.
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});

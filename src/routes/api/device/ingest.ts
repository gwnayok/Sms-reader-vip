import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/device/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { ingestDevice } = await import("@/lib/sms/store.server");
        let payload: unknown = null;
        try {
          payload = await request.json();
        } catch {
          payload = null;
        }
        const result = await ingestDevice(request.headers.get("authorization"), payload);
        return Response.json(result.body, { status: result.status });
      },
    },
  },
});

import { db, persist, resetDb } from "@/lib/server/db";
import { undo } from "@/lib/server/execute";

// Admin ops: chaos toggles, demo reset, undo.
export async function POST(req: Request) {
  const body = await req.json();
  switch (body.op) {
    case "chaos": {
      const d = db();
      d.chaos = { ...d.chaos, ...body.chaos };
      persist();
      return Response.json({ chaos: d.chaos });
    }
    case "reset":
      resetDb();
      return Response.json({ ok: true });
    case "undo":
      try {
        return Response.json(undo(String(body.auditId), body.role ?? "viewer"));
      } catch (e) {
        return Response.json({ status: "error", summary: String((e as Error).message) });
      }
    default:
      return Response.json({ error: "unknown op" }, { status: 400 });
  }
}

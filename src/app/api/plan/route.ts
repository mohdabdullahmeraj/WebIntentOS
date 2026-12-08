import { plan } from "@/lib/server/planner";

export async function POST(req: Request) {
  const { goal, path, role } = await req.json();
  if (!goal || typeof goal !== "string" || goal.length > 500) {
    return Response.json({ error: "goal must be a string under 500 chars" }, { status: 400 });
  }
  const r = ["viewer", "agent", "manager"].includes(role) ? role : "viewer";
  const result = await plan(goal, { path, role: r });
  return Response.json(result);
}

import { execute } from "@/lib/server/execute";

export async function POST(req: Request) {
  const body = await req.json();
  const role = ["viewer", "agent", "manager"].includes(body.role) ? body.role : "viewer";
  const result = await execute({ ...body, role });
  return Response.json(result);
}

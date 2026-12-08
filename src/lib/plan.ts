import { z } from "zod";
import { getAction } from "./actions/registry";

// Plan format produced by the planner (LLM or offline templates) and run by the executor.
// Data flows between steps with references:  "$s1.output.amount"  (whole value)
// or templates inside strings:               "Refund for {{s3.output.cause}}"
// Bulk steps: "forEach": "$s1.output.payments" runs the step once per item; params and "if"
// can use "$item.id" / "{{item.name}}" for the current item.

export const StepSchema = z.object({
  id: z.string().regex(/^s\d+$/),
  action: z.string(),
  params: z.record(z.string(), z.unknown()).default({}),
  dependsOn: z.array(z.string()).optional(),
  if: z.string().optional(),
  forEach: z.string().optional(),
  why: z.string().optional(),
});

export const PlanResponseSchema = z.object({
  intent: z.object({
    summary: z.string(),
    goalType: z.string().optional(),
    entities: z.record(z.string(), z.unknown()).optional(),
  }),
  clarification: z
    .object({ question: z.string(), options: z.array(z.string()).max(5).optional() })
    .nullable()
    .optional(),
  steps: z.array(StepSchema).max(12).default([]),
});

export type Step = z.infer<typeof StepSchema>;
export type PlanResponse = z.infer<typeof PlanResponseSchema>;

const WHOLE_REF = /^\$(?:(s\d+)\.output|(item))((?:\.[\w]+|\[\d+\])*)$/;
const TEMPLATE_REF = /\{\{\s*(?:(s\d+)\.output|(item))((?:\.[\w]+|\[\d+\])*)\s*\}\}/g;

export function isRef(v: unknown) {
  return typeof v === "string" && (WHOLE_REF.test(v) || /\{\{\s*(s\d+\.output|item)/.test(v));
}

function usesItem(v: unknown): boolean {
  if (typeof v === "string") return /\$item|\{\{\s*item/.test(v);
  if (Array.isArray(v)) return v.some(usesItem);
  if (v && typeof v === "object") return Object.values(v).some(usesItem);
  return false;
}

function getPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
  let cur: any = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

function refsIn(v: unknown): string[] {
  if (typeof v === "string") {
    const out: string[] = [];
    const m = v.match(WHOLE_REF);
    if (m?.[1]) out.push(m[1]);
    for (const t of v.matchAll(TEMPLATE_REF)) if (t[1]) out.push(t[1]);
    return out;
  }
  if (Array.isArray(v)) return v.flatMap(refsIn);
  if (v && typeof v === "object") return Object.values(v).flatMap(refsIn);
  return [];
}

export function resolveValue(v: unknown, outputs: Record<string, unknown>): unknown {
  if (typeof v === "string") {
    const m = v.match(WHOLE_REF);
    if (m) return getPath(outputs[m[1] ?? "item"], m[3]);
    return v.replace(TEMPLATE_REF, (_, s, it, p) => {
      const r = getPath(outputs[s ?? "item"], p);
      return r === undefined ? "" : typeof r === "object" ? JSON.stringify(r) : String(r);
    });
  }
  if (Array.isArray(v)) return v.map((x) => resolveValue(x, outputs));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveValue(x, outputs)]));
  return v;
}

export function resolveParams(params: Record<string, unknown>, outputs: Record<string, unknown>) {
  const out = resolveValue(params, outputs) as Record<string, unknown>;
  // Drop params that resolved to undefined/empty so optional fields stay optional.
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === null || out[k] === "") delete out[k];
  return out;
}

// Safe condition evaluator: "$s3.output.side == 'merchant' && $s3.output.debited == true"
// Supports == != > < >= <= && || and bare truthy refs. No eval().
export function evalCondition(cond: string, outputs: Record<string, unknown>): boolean {
  const orParts = cond.split("||");
  return orParts.some((orp) =>
    orp.split("&&").every((part) => {
      const m = part.trim().match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
      const val = (s: string): unknown => {
        s = s.trim();
        if (s.startsWith("$")) return resolveValue(s, outputs);
        if (/^['"].*['"]$/.test(s)) return s.slice(1, -1);
        if (s === "true") return true;
        if (s === "false") return false;
        if (s === "null") return null;
        if (!isNaN(Number(s))) return Number(s);
        return s;
      };
      if (!m) {
        const neg = part.trim().startsWith("!");
        const v = val(part.trim().replace(/^!/, ""));
        const truthy = Array.isArray(v) ? v.length > 0 : Boolean(v);
        return neg ? !truthy : truthy;
      }
      const a = val(m[1]);
      const b = val(m[3]);
      switch (m[2]) {
        // Comparing with true/false checks truthiness ("refundable == true" works for amounts too).
        case "==": return typeof b === "boolean" ? Boolean(a) === b : typeof a === "boolean" ? a === Boolean(b) : String(a) === String(b);
        case "!=": return typeof b === "boolean" ? Boolean(a) !== b : typeof a === "boolean" ? a !== Boolean(b) : String(a) !== String(b);
        case ">": return Number(a) > Number(b);
        case "<": return Number(a) < Number(b);
        case ">=": return Number(a) >= Number(b);
        case "<=": return Number(a) <= Number(b);
      }
      return false;
    }),
  );
}

// Structural validation (no AI): actions exist, refs point backwards, params match schemas.
export function validateSteps(steps: Step[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const s of steps) {
    const def = getAction(s.action);
    if (!def) {
      errors.push(`${s.id}: unknown action "${s.action}"`);
      seen.add(s.id);
      continue;
    }
    if (seen.has(s.id)) errors.push(`${s.id}: duplicate step id`);
    for (const dep of s.dependsOn ?? []) if (!seen.has(dep)) errors.push(`${s.id}: dependsOn "${dep}" is not an earlier step`);
    for (const r of [...refsIn(s.params), ...refsIn(s.if ?? "").concat(s.if ? [...s.if.matchAll(/\$(s\d+)\./g)].map((m) => m[1]) : [])]) {
      if (!seen.has(r)) errors.push(`${s.id}: references "${r}" which is not an earlier step`);
    }
    if (s.forEach) {
      const m = s.forEach.match(/^\$(s\d+)\.output(\.\w+)*$/);
      if (!m) errors.push(`${s.id}: forEach must be a reference like "$s1.output.payments"`);
      else if (!seen.has(m[1])) errors.push(`${s.id}: forEach references "${m[1]}" which is not an earlier step`);
    } else if (usesItem(s.params) || usesItem(s.if ?? "")) {
      errors.push(`${s.id}: uses $item but has no "forEach"`);
    }
    for (const [k, v] of Object.entries(s.params)) {
      if (typeof v === "string" && /^\$s\d+\.output\.(ids|payments|orders|rows|logs)$/.test(v)) {
        errors.push(`${s.id}.${k}: "${v}" is a list; use "forEach": "${v}" and "$item" (or "$item.id") instead`);
      }
    }
    const schema = def.params as unknown as z.ZodObject<z.ZodRawShape>;
    const literal: Record<string, unknown> = {};
    const refKeys = new Set<string>();
    for (const [k, v] of Object.entries(s.params)) {
      if (isRef(v)) refKeys.add(k);
      else literal[k] = v;
    }
    const shape = schema.shape ?? {};
    for (const k of Object.keys(s.params)) if (!(k in shape)) errors.push(`${s.id}: unknown param "${k}" for ${s.action}`);
    const res = schema.partial().safeParse(literal);
    if (!res.success) errors.push(...res.error.issues.map((i) => `${s.id}.${i.path.join(".")}: ${i.message}`));
    for (const [k, f] of Object.entries(shape)) {
      if (!(f as z.ZodTypeAny).isOptional() && !(k in literal) && !refKeys.has(k)) errors.push(`${s.id}: missing required param "${k}"`);
    }
    seen.add(s.id);
  }
  return errors;
}

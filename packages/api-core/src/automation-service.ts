import { and, eq } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { tables as t } from "@around-you/database";
import { z } from "zod";
import { notFound, parse, type AuthContext } from "./core";

/**
 * Opt-in home automation rules. Location-based triggers only fire for
 * members who are actively sharing with the rule owner (enforced where
 * events are produced: geofence events require active sharing).
 */
export const automationTrigger = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("geofence"), geofenceId: z.string().uuid(), transition: z.enum(["arrive", "leave"]), userId: z.string().uuid().optional() }),
  z.object({ kind: z.literal("household_away"), circleId: z.string().uuid(), geofenceId: z.string().uuid() }),
  z.object({ kind: z.literal("camera_event"), cameraId: z.string().uuid(), events: z.array(z.enum(["motion", "person", "vehicle", "animal", "package", "doorbell"])).min(1), zone: z.string().optional() }),
  z.object({ kind: z.literal("camera_offline"), cameraId: z.string().uuid() }),
  z.object({ kind: z.literal("storage_threshold"), pct: z.number().min(50).max(99) }),
]);
export const automationAction = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("notify"), userIds: z.array(z.string().uuid()).max(20).optional(), message: z.string().max(140) }),
  z.object({ kind: z.literal("show_camera"), cameraId: z.string().uuid() }),
  z.object({ kind: z.literal("set_privacy_mode"), cameraIds: z.array(z.string().uuid()).min(1), on: z.boolean() }),
  z.object({ kind: z.literal("start_recording"), cameraIds: z.array(z.string().uuid()).min(1), minutes: z.number().int().min(1).max(60) }),
]);
const ruleInput = z.object({ name: z.string().trim().min(1).max(60), propertyId: z.string().uuid().optional(), enabled: z.boolean().default(true), trigger: automationTrigger, actions: z.array(automationAction).min(1).max(5) });

export type AutomationTrigger = z.infer<typeof automationTrigger>;
export type AutomationAction = z.infer<typeof automationAction>;

export async function createRule(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(ruleInput, input);
  const [r] = await db.insert(t.automationRules).values({ ownerId: ctx.userId, name: d.name, propertyId: d.propertyId ?? null, enabled: d.enabled, trigger: d.trigger, actions: d.actions }).returning({ id: t.automationRules.id });
  return r!;
}
export const listRules = (db: Db, ctx: AuthContext) => db.select().from(t.automationRules).where(eq(t.automationRules.ownerId, ctx.userId));
export async function updateRule(db: Db, ctx: AuthContext, id: string, input: unknown) {
  const d = parse(ruleInput.partial(), input);
  const r = await db.update(t.automationRules).set(d).where(and(eq(t.automationRules.id, id), eq(t.automationRules.ownerId, ctx.userId))).returning({ id: t.automationRules.id });
  if (!r.length) throw notFound("Automation");
  return { saved: true };
}
export async function deleteRule(db: Db, ctx: AuthContext, id: string) {
  const r = await db.delete(t.automationRules).where(and(eq(t.automationRules.id, id), eq(t.automationRules.ownerId, ctx.userId))).returning({ id: t.automationRules.id });
  if (!r.length) throw notFound("Automation");
  return { deleted: true };
}

/** Pure matcher used by the event pipeline. */
export function ruleMatches(trigger: AutomationTrigger, ev: { kind: string; [k: string]: unknown }): boolean {
  switch (trigger.kind) {
    case "geofence":
      return ev.kind === "geofence" && ev.geofenceId === trigger.geofenceId && ev.transition === trigger.transition && (!trigger.userId || ev.userId === trigger.userId);
    case "camera_event":
      return ev.kind === "camera_event" && ev.cameraId === trigger.cameraId && trigger.events.includes(ev.event as never) && (!trigger.zone || ev.zone === trigger.zone);
    case "camera_offline":
      return ev.kind === "camera_offline" && ev.cameraId === trigger.cameraId;
    case "storage_threshold":
      return ev.kind === "storage" && typeof ev.pct === "number" && ev.pct >= trigger.pct;
    case "household_away":
      return ev.kind === "household_away" && ev.circleId === trigger.circleId;
  }
}

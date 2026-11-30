import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/** Helpers for PostGIS queries (geography → meters). */
export const lat = (col: AnyPgColumn) => sql<number>`ST_Y(${col}::geometry)`;
export const lng = (col: AnyPgColumn) => sql<number>`ST_X(${col}::geometry)`;
export const point = (p: { lat: number; lng: number }) => sql`ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography`;
export const withinMeters = (col: AnyPgColumn, p: { lat: number; lng: number }, m: number): SQL =>
  sql`ST_DWithin(${col}, ${point(p)}, ${m})`;
export const distanceTo = (col: AnyPgColumn, p: { lat: number; lng: number }) => sql<number>`ST_Distance(${col}, ${point(p)})`;

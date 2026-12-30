"use server";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { VERSION_APPLICATION } from "@/lib/version";

import { lireSession } from "./session";

/** Retient, sur le compte, la version en service : le message « mise à jour effectuée » ne vient qu'une fois. */
export async function retenirVersionVue(): Promise<void> {
  const session = await lireSession();
  if (!session || !VERSION_APPLICATION) return;
  await db.update(users).set({ versionVue: VERSION_APPLICATION }).where(eq(users.id, session.userId));
}

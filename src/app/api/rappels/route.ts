import type { NextRequest } from "next/server";

import { db } from "@/db";
import { organizations } from "@/db/schema";
import { alerterErreurs, jetonValide, lancerRappels } from "@/lib/rappels";

export const dynamic = "force-dynamic";

/** Appelée par la minuterie du serveur seul. Sans le bon jeton, elle n'existe pas. */
export async function POST(requete: NextRequest) {
  if (!jetonValide(requete.headers.get("x-minuterie"))) return new Response(null, { status: 404 });
  const entreprises = await db.select({ id: organizations.id }).from(organizations);
  for (const e of entreprises) {
    lancerRappels(e.id);
    await alerterErreurs(e.id);
  }
  return Response.json({ ok: true });
}

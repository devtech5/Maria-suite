import { asc } from "drizzle-orm";

import { db } from "@/db";
import { organizations } from "@/db/schema";

/**
 * Le logo de l'entreprise, sans session : l'écran de connexion le montre.
 * L'adresse porte la version de la fiche, elle change avec le logo : le
 * navigateur peut garder l'image.
 */
export async function GET() {
  const [o] = await db.select({ logo: organizations.logo }).from(organizations).orderBy(asc(organizations.createdAt)).limit(1);
  const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(o?.logo ?? "");
  if (!m) return new Response(null, { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}

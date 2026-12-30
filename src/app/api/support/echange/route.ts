import { estEditeur } from "@/modules/support/donnees";
import { clientDeLaCle, recevoirPour } from "@/modules/support/echange";
import { messageClient } from "@/modules/support/regles";

export const dynamic = "force-dynamic";

/** Cinquante retours de trois mille caractères tiennent largement dedans. */
const TAILLE_MAX = 1_000_000;

/** Reçoit les retours d'une installation cliente, reconnue par sa clé. Ailleurs que chez l'éditeur, n'existe pas. */
export async function POST(requete: Request) {
  if (!estEditeur()) return new Response(null, { status: 404 });
  const cle = /^Bearer ([\w-]{20,200})$/.exec(requete.headers.get("authorization") ?? "")?.[1];
  const client = cle ? await clientDeLaCle(cle) : null;
  if (!client) return new Response(null, { status: 401 });
  if (Number(requete.headers.get("content-length") ?? TAILLE_MAX + 1) > TAILLE_MAX) return new Response(null, { status: 413 });
  const lu = messageClient.safeParse(await requete.json().catch(() => null));
  if (!lu.success) return new Response(null, { status: 400 });
  return Response.json(await recevoirPour(client, lu.data));
}

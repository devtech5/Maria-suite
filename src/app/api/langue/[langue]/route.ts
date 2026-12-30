import { TEXTES_EN } from "@/langue/en";

/**
 * Le dictionnaire, posé dans le <head> avant l'application. Public : la page
 * de connexion le charge aussi, et il ne contient que des textes d'écran.
 * L'adresse porte sa version, le navigateur peut donc le garder.
 */
export async function GET(_requete: Request, { params }: { params: Promise<{ langue: string }> }) {
  if ((await params).langue !== "en") return new Response(null, { status: 404 });
  return new Response(`globalThis.mariaTextes=${JSON.stringify(TEXTES_EN).replace(/</g, "\\u003c")}`, {
    headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}

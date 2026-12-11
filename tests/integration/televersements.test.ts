import { mkdtempSync, readdirSync, utimesSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { TAILLE_MAX_TELEVERSEMENT } from "@/lib/taille-fichiers";
import { EN_TETE_NOM, PREFIXE_JETON } from "@/lib/televersements-commun";

// Le dépôt de fichiers vit dans un dossier jetable : le même adaptateur disque qu'en production.
const racine = mkdtempSync(join(tmpdir(), "maria-televersements-"));
process.env.STOCKAGE_LOCAL = racine;

const ORG = "0190a000-0000-7000-8000-000000000001";
const AWA = "0190a000-0000-7000-8000-0000000000a1";
const KONE = "0190a000-0000-7000-8000-0000000000b2";

const session = vi.hoisted(() => ({ courante: null as null | { organizationId: string; userId: string; verrouillee: boolean } }));
vi.mock("@/lib/auth/dal", () => ({ session: async () => session.courante }));
// Hors requête, `after` n'a pas de réponse à attendre : la purge se teste à part.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));

const { POST } = await import("@/app/api/televersements/route");
const { resoudreTeleversements } = await import("@/lib/televersements");
const { purgerTeleversements } = await import("@/lib/stockage");

function envoi(contenu: Uint8Array<ArrayBuffer>, nom = "plan d'étage.pdf", type = "application/pdf") {
  return new Request("http://maria.test/api/televersements", {
    method: "POST",
    headers: { [EN_TETE_NOM]: encodeURIComponent(nom), "content-type": type },
    body: contenu,
  });
}

async function jetonPour(qui: string, contenu: Uint8Array<ArrayBuffer> = new TextEncoder().encode("%PDF-1.4 plan")): Promise<string> {
  session.courante = { organizationId: ORG, userId: qui, verrouillee: false };
  const reponse = await POST(envoi(contenu));
  expect(reponse.status).toBe(200);
  return ((await reponse.json()) as { jeton: string }).jeton;
}

describe("envoi préalable d'un fichier, puis reprise par son jeton", () => {
  it("le formulaire reçoit le fichier d'origine, octet pour octet, à la place du jeton", async () => {
    const contenu = new TextEncoder().encode("%PDF-1.4 plan du rez-de-chaussée");
    const jeton = await jetonPour(AWA, contenu);

    const donnees = new FormData();
    donnees.set("titre", "Plan");
    donnees.append("fichier", `${PREFIXE_JETON}${jeton}`);
    donnees.append("fichier", new File([new TextEncoder().encode("direct")], "direct.txt", { type: "text/plain" }));
    expect(await resoudreTeleversements(donnees)).toBeNull();

    const [repris, direct] = donnees.getAll("fichier") as File[];
    expect(repris).toBeInstanceOf(File);
    expect(repris.name).toBe("plan d'étage.pdf");
    expect(repris.type).toBe("application/pdf");
    expect(new Uint8Array(await repris.arrayBuffer())).toEqual(contenu);
    // Un fichier reçu directement passe tel quel, comme avant.
    expect(direct.name).toBe("direct.txt");
    expect(donnees.get("titre")).toBe("Plan");
  });

  it("un jeton ne vaut que pour le compte qui a envoyé le fichier", async () => {
    const jeton = await jetonPour(AWA);
    session.courante = { organizationId: ORG, userId: KONE, verrouillee: false };
    const donnees = new FormData();
    donnees.set("fichier", `${PREFIXE_JETON}${jeton}`);
    expect(await resoudreTeleversements(donnees)).toMatch(/n'est plus disponible/);
  });

  it("un jeton retouché ne mène à rien", async () => {
    const jeton = await jetonPour(AWA);
    const donnees = new FormData();
    donnees.set("fichier", `${PREFIXE_JETON}${jeton.slice(0, -2)}xx`);
    expect(await resoudreTeleversements(donnees)).toMatch(/n'est plus disponible/);
  });

  it("refuse un fichier de plus de 50 Mo, et l'envoi sans session", async () => {
    session.courante = { organizationId: ORG, userId: AWA, verrouillee: false };
    const tropLourd = await POST(envoi(new Uint8Array(TAILLE_MAX_TELEVERSEMENT + 1)));
    expect(tropLourd.status).toBe(413);
    expect(((await tropLourd.json()) as { message: string }).message).toMatch(/50 Mo au plus par fichier/);

    session.courante = null;
    expect((await POST(envoi(new TextEncoder().encode("x")))).status).toBe(401);
  });

  it("refuse un envoi sans l'en-tête maison, qu'un autre site ne peut pas poser", async () => {
    session.courante = { organizationId: ORG, userId: AWA, verrouillee: false };
    const requete = new Request("http://maria.test/api/televersements", { method: "POST", body: new TextEncoder().encode("x") });
    expect((await POST(requete)).status).toBe(400);
  });
});

describe("purge des envois jamais repris", () => {
  it("efface les envois de plus d'un jour, et rien d'autre", async () => {
    const dossier = join(racine, ORG, "televersements");
    mkdirSync(dossier, { recursive: true });
    const vieux = "0190a000-0000-7000-8000-00000000000a";
    const recent = "0190a000-0000-7000-8000-00000000000b";
    writeFileSync(join(dossier, vieux), "vieux");
    writeFileSync(join(dossier, recent), "récent");
    const ilYaDeuxJours = new Date(Date.now() - 2 * 86_400_000);
    utimesSync(join(dossier, vieux), ilYaDeuxJours, ilYaDeuxJours);
    // Une pièce déposée pour de bon, aussi vieille : jamais touchée.
    const piece = join(racine, ORG, "0190a000-0000-7000-8000-00000000000c.pdf");
    writeFileSync(piece, "pièce");
    utimesSync(piece, ilYaDeuxJours, ilYaDeuxJours);

    expect(await purgerTeleversements(new Date(Date.now() - 86_400_000))).toBeGreaterThanOrEqual(1);
    const restants = readdirSync(dossier);
    expect(restants).toContain(recent);
    expect(restants).not.toContain(vieux);
    expect(readdirSync(join(racine, ORG))).toContain("0190a000-0000-7000-8000-00000000000c.pdf");
  });
});

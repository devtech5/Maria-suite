"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { contexteRequete } from "@/lib/audit";
import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";

import { ouvrirPourSigner, refuserPour, signerPour, type Acces, type Origine, type VueSignataire } from "./donnees";
import { annoncerRefus, donnerSuite } from "./envoi";
import { MODES_TRACE, motifValide } from "./regles";

/**
 * Gestes du signataire. PUBLIQUES : un extérieur n'a pas de compte, son lien
 * signé (et son code, s'il y en a un) fait foi à CHAQUE appel. Un
 * collaborateur, lui, désigne sa place et c'est sa session qui prouve que
 * c'est la sienne.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ce que l'écran sait de son accès. Jamais cru : revérifié à chaque geste. */
export type Cle = { jeton: string; code?: string } | { signataireId: string };

const schemaCle = z.union([z.object({ jeton: z.string().max(1000), code: z.string().max(20).optional() }), z.object({ signataireId: z.string().regex(UUID) })]);

async function accesDe(brute: Cle): Promise<Acces> {
  const cle = schemaCle.parse(brute);
  if ("jeton" in cle) return { par: "lien", jeton: cle.jeton, code: cle.code };
  const session = await exigerEntreprise();
  const refus = await refusDroit("documents.signature.signer");
  if (refus) throw new Error(refus.erreur);
  return { par: "compte", organizationId: session.organizationId, userId: session.userId, signataireId: cle.signataireId };
}

async function origine(): Promise<Origine> {
  const { ipAddress, userAgent } = await contexteRequete();
  return { adresseIp: ipAddress, appareil: userAgent };
}

function lisible(erreur: unknown): string {
  // `exigerEntreprise` redirige en levant : ce n'est pas une erreur à afficher.
  if (erreur instanceof Error && "digest" in erreur) throw erreur;
  const message = erreur instanceof Error && !(erreur instanceof z.ZodError) ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Signature refusée", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

function rafraichir() {
  revalidatePath("/documents", "layout");
  revalidatePath("/a-signer", "layout");
}

export async function ouvrirDocumentASigner(cle: Cle): Promise<{ ok: true; vue: VueSignataire } | { ok: false; message: string }> {
  try {
    return { ok: true, vue: await ouvrirPourSigner(await accesDe(cle), await origine()) };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const schemaSaisie = z.object({
  mode: z.enum(MODES_TRACE),
  signature: z.string().max(40_000),
  paraphe: z.string().max(40_000).nullable(),
  mentions: z.record(z.string().regex(UUID), z.string().max(500)),
  accord: z.literal(true, "Cochez la case d'accord pour signer."),
  garder: z.boolean(),
});

export async function signerDocument(cle: Cle, saisie: z.input<typeof schemaSaisie>): Promise<{ ok: true; complete: boolean } | { ok: false; message: string }> {
  const analyse = schemaSaisie.safeParse(saisie);
  if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
  const { garder, mode, signature, paraphe, mentions } = analyse.data;
  try {
    const suite = await signerPour(await accesDe(cle), { mode, signature, paraphe, mentions }, garder, await origine());
    // La signature est acquise : prévenir les suivants peut échouer sans qu'on la fasse recommencer.
    await donnerSuite(suite).catch((erreur) => console.error(`Signature ${suite.reference} : suite incomplète`, erreur));
    rafraichir();
    return { ok: true, complete: suite.complete };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function refuserDocument(cle: Cle, motif: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const propre = motifValide(motif);
  if (!propre) return { ok: false, message: "Dites en quelques mots pourquoi vous refusez." };
  try {
    const suite = await refuserPour(await accesDe(cle), propre, await origine());
    await annoncerRefus(suite, propre);
    rafraichir();
    return { ok: true };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

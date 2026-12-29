"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { contexteRequete } from "@/lib/audit";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs, refusDroit } from "@/lib/droits/garde";

import { motifValide, MODES_TRACE } from "../signatures/regles";
import { reglerCircuitPour, retirerSignaturePour, signerFichePour } from "./donnees";
import { estTypeFiche, peutReglerCircuits, type TypeFiche } from "./regles";

type Resultat = { ok: true } | { ok: false; message: string };

const schema = z.object({
  billet: z.string().max(8000),
  mode: z.enum(MODES_TRACE),
  signature: z.string().max(40_000),
  garder: z.boolean(),
  /** Personne présente dont la fiche ne connaît pas le nom. */
  nom: z.string().max(200).optional(),
});

function lisible(erreur: unknown): string {
  // `exigerEntreprise` redirige en levant : ce n'est pas une erreur à afficher.
  if (erreur instanceof Error && "digest" in erreur) throw erreur;
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Signature de fiche refusée", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

const origine = async () => {
  const { ipAddress, userAgent } = await contexteRequete();
  return { adresseIp: ipAddress, appareil: userAgent };
};

function rafraichir(lien: string) {
  revalidatePath(lien.split("?")[0]);
  revalidatePath("/a-signer");
  revalidatePath("/signatures");
}

/** Pose une signature sur une fiche de l'application, avec le billet remis par son écran. */
export async function signerFiche(saisie: z.input<typeof schema>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("documents.signature.signer");
  if (refus) return { ok: false, message: refus.erreur };
  const analyse = schema.safeParse(saisie);
  if (!analyse.success) return { ok: false, message: "Signature illisible. Recommencez." };
  const { billet, mode, signature, garder, nom } = analyse.data;
  try {
    const { lien } = await signerFichePour(session.organizationId, session.userId, billet, { mode, signature, nom }, garder, await origine());
    rafraichir(lien);
    return { ok: true };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Retire ma signature, ou celle que j'ai recueillie. Motif obligatoire. */
export async function retirerSignature(id: string, motif: string): Promise<Resultat> {
  const session = await exigerEntreprise();
  const propre = motifValide(motif);
  if (!propre) return { ok: false, message: "Dites en quelques mots pourquoi." };
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Signature introuvable." };
  try {
    const { lien } = await retirerSignaturePour(session.organizationId, session.userId, id, propre, await origine());
    rafraichir(lien);
    return { ok: true };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const schemaCircuit = z.object({
  type: z.string().refine(estTypeFiche),
  /** `null` : revenir à l'ordre de départ. */
  etapes: z.array(z.object({ place: z.string().min(1).max(60) })).min(1).max(12).nullable(),
  dansLOrdre: z.boolean(),
});

/** Règle qui signe un type de fiche, et dans quel ordre. */
export async function reglerCircuit(saisie: { type: string; etapes: { place: string }[] | null; dansLOrdre: boolean }): Promise<Resultat> {
  const session = await exigerEntreprise();
  if (!peutReglerCircuits(await droitsActifs())) return { ok: false, message: "Seule la direction règle les circuits de signature." };
  const analyse = schemaCircuit.safeParse(saisie);
  if (!analyse.success) return { ok: false, message: "Gardez au moins une case de signature." };
  try {
    await reglerCircuitPour(session.organizationId, session.userId, analyse.data as { type: TypeFiche; etapes: { place: string }[] | null; dansLOrdre: boolean }, await origine());
    revalidatePath("/signatures/circuits");
    return { ok: true };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

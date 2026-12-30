"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { exigerEntreprise } from "@/lib/auth/dal";
import type { Droit } from "@/lib/droits/catalogue";
import { refusDroit } from "@/lib/droits/garde";

import { adresseProductionValide, type ModeleFne, type PaiementFne } from "./regles";
import { certifierPiece, enregistrerReglagesFne, fneDisponible, leverDoute, propositionFne } from "./service";

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

async function operer(droit: Droit, travail: (organizationId: string, userId: string) => Promise<Resultat>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit(droit);
  if (refus) return { ok: false, message: refus.erreur };
  try {
    return await travail(session.organizationId, session.userId);
  } catch (erreur) {
    // Nos messages sont écrits pour l'utilisateur ; une erreur de base reste au serveur.
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 600) return { ok: false, message };
    console.error("fne", erreur);
    return { ok: false, message: "L'opération a échoué. Réessayez." };
  }
}

const texte = z.string().trim().max(120, "120 caractères au plus.");
const cle = z.string().trim().max(500, "Clé trop longue.").regex(/^[\x21-\x7e]*$/, "La clé ne contient ni espace ni accent.");
const saisieReglages = z.object({
  actif: z.boolean(),
  environnement: z.enum(["test", "production"]),
  adresseProduction: z.string().trim().max(200),
  cleTest: cle,
  cleProduction: cle,
  etablissement: texte,
  pointDeVente: texte,
  regime: z.enum(["RNI", "RSI", "RME", "TEE"]),
});

export async function reglerFne(saisie: z.input<typeof saisieReglages>): Promise<Resultat> {
  return operer("organisation.parametres.gerer", async (organizationId, userId) => {
    if (!fneDisponible()) return { ok: false, message: "La FNE ne concerne que la Côte d'Ivoire." };
    const analyse = saisieReglages.safeParse(saisie);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const v = analyse.data;
    const adresseProduction = v.adresseProduction ? adresseProductionValide(v.adresseProduction) : null;
    if (v.adresseProduction && !adresseProduction) return { ok: false, message: "Adresse de production : elle commence par https:// et finit par dgi.gouv.ci." };
    await enregistrerReglagesFne(organizationId, userId, { ...v, adresseProduction });
    revalidatePath("/entreprise", "layout");
    revalidatePath("/commercial", "layout");
    return { ok: true, message: v.actif ? "FNE activée. Le bouton « Certifier » paraît sur les factures émises." : "Réglages enregistrés. La FNE reste éteinte." };
  });
}

const id = z.uuid("Pièce inconnue.");
const saisieCertification = z.object({
  modele: z.enum(["B2B", "B2C", "B2G", "B2F"]),
  paiement: z.enum(["deferred", "cash", "mobile-money", "transfer", "check", "card"]),
  devise: z.string().max(3).nullable(),
  cours: z.number().positive().max(100_000).nullable(),
});

export async function proposerFne(pieceId: string): Promise<{ modele: ModeleFne; paiement: PaiementFne } | null> {
  const session = await exigerEntreprise();
  if (await refusDroit("commercial.piece.gerer")) return null;
  if (!id.safeParse(pieceId).success) return null;
  return propositionFne(session.organizationId, pieceId);
}

export async function certifierFne(pieceId: string, saisie: z.input<typeof saisieCertification>): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId, userId) => {
    const analyse = z.object({ id, s: saisieCertification }).safeParse({ id: pieceId, s: saisie });
    if (!analyse.success) return { ok: false, message: "Vérifiez le type de client, le paiement et le cours." };
    const c = await certifierPiece(organizationId, userId, analyse.data.id, analyse.data.s);
    revalidatePath("/commercial", "layout");
    if (c.statut === "certifiee") return { ok: true, message: `Certifiée par la DGI sous le numéro ${c.reference}.${c.soldeStickers !== null ? ` Stickers restants : ${c.soldeStickers}.` : ""}` };
    // Un échec est écrit en base : l'écran doit se relire, d'où `ok` faux mais page rafraîchie.
    return { ok: false, message: c.statut === "incertaine" ? `${c.erreur} Vérifiez dans l'espace FNE avant de renvoyer.` : (c.erreur ?? "Refusée par la DGI.") };
  });
}

const trouvee = z.object({
  reference: z.string().trim().min(5, "Recopiez le numéro FNE.").max(60),
  jeton: z.string().trim().min(5, "Recopiez le lien du code QR.").max(500).regex(/^[\x21-\x7e]+$/, "Le lien ne contient ni espace ni accent."),
});

export async function verifierFne(pieceId: string, saisie: z.input<typeof trouvee> | null): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId, userId) => {
    if (!id.safeParse(pieceId).success) return { ok: false, message: "Pièce inconnue." };
    const analyse = saisie ? trouvee.safeParse(saisie) : null;
    if (analyse && !analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    await leverDoute(organizationId, userId, pieceId, analyse?.data ?? null);
    revalidatePath("/commercial", "layout");
    return { ok: true, message: saisie ? "Certification rattachée." : "La pièce peut être renvoyée." };
  });
}

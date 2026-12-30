"use server";

import { revalidatePath } from "next/cache";

import { aujourdhuiPour } from "@/modules/crm/requetes";
import { lireQuantiteSaisie } from "@/modules/projets/journal-regles";

import { accesMagasin } from "./acces";
import { affecterPour, annulerBonPour, basculerSitePour, deciderBonPour, etablirBonPour, ouvrirSitePour, reglerArticlePour, retirerPour } from "./requetes";

export type Resultat = { ok: boolean; message: string; id?: string };
type Acces = Awaited<ReturnType<typeof accesMagasin>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texte = (d: FormData, c: string): string => {
  const v = d.get(c);
  return typeof v === "string" ? v.trim() : "";
};
const exigerId = (id: unknown, quoi: string): string => {
  if (typeof id !== "string" || !UUID.test(id)) throw new Error(`${quoi} introuvable.`);
  return id;
};

async function agir(geste: (a: Acces) => Promise<string | { message: string; id: string }>): Promise<Resultat> {
  const a = await accesMagasin();
  if (!a.utiliser) return { ok: false, message: "Les magasins de chantier ne sont pas ouverts à votre compte." };
  try {
    const r = await geste(a);
    revalidatePath("/magasin", "layout");
    return typeof r === "string" ? { ok: true, message: r } : { ok: true, ...r };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 240) return { ok: false, message };
    console.error("Magasin", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function etablirBon(d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    let lignes: unknown = null;
    try {
      lignes = JSON.parse(texte(d, "lignes") || "[]");
    } catch {
      lignes = null;
    }
    const { id, numero } = await etablirBonPour(
      a.org,
      a.acteur,
      {
        siteId: exigerId(texte(d, "siteId"), "Site"),
        nature: texte(d, "nature"),
        jour: texte(d, "jour"),
        tiersNom: texte(d, "tiersNom"),
        reference: texte(d, "reference"),
        motif: texte(d, "motif"),
        retourPrevu: texte(d, "retourPrevu"),
        autreSiteId: texte(d, "autreSiteId") ? exigerId(texte(d, "autreSiteId"), "Site") : undefined,
        bonOrigineId: texte(d, "bonOrigineId") || undefined,
        lignes,
      },
      await aujourdhuiPour(a.org),
    );
    return { message: `${numero} établi : il attend d'être accepté.`, id };
  });
}

export async function deciderBon(id: string, accepter: boolean, note: string, quantites: Record<string, string>): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(id, "Bon");
    const lues: Record<string, number> = {};
    for (const [ligne, saisie] of Object.entries(quantites ?? {}).slice(0, 100)) {
      const brut = String(saisie).trim();
      const q = /^0+([.,]0+)?$/.test(brut) ? 0 : lireQuantiteSaisie(brut);
      if (q === null) throw new Error("Une quantité est illisible.");
      lues[ligne] = q;
    }
    const r = await deciderBonPour(a.org, a.acteur, id, { accepter: accepter === true, note: String(note ?? ""), quantites: lues });
    if (!accepter) return `${r.numero} refusé.`;
    return r.arrivee ? `${r.numero} accepté. ${r.arrivee} attend à l'arrivée.` : `${r.numero} accepté, le stock est à jour.`;
  });
}

export async function annulerBon(id: string, motif: string): Promise<Resultat> {
  return agir(async (a) => `${(await annulerBonPour(a.org, a.acteur, exigerId(id, "Bon"), String(motif ?? ""))).numero} annulé.`);
}

export async function ouvrirSite(d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    const magasiniers = d.getAll("magasiniers").filter((v): v is string => typeof v === "string" && UUID.test(v));
    const r = await ouvrirSitePour(a.org, a.acteur, { projetId: exigerId(texte(d, "projetId"), "Projet"), nom: texte(d, "nom"), localite: texte(d, "localite"), magasiniers });
    return `Site « ${r.nom} » ouvert${magasiniers.length ? "" : " : il lui faut un magasinier"}.`;
  });
}

export async function basculerSite(siteId: string): Promise<Resultat> {
  return agir(async (a) => {
    const r = await basculerSitePour(a.org, a.acteur, exigerId(siteId, "Site"));
    return `${r.nom} ${r.actif ? "rouvert" : "fermé"}.`;
  });
}

export async function affecter(siteId: string, userId: string): Promise<Resultat> {
  return agir(async (a) => {
    const r = await affecterPour(a.org, a.acteur, exigerId(siteId, "Site"), exigerId(userId, "Compte"));
    return `${r.nom} tient ${r.site}.`;
  });
}

export async function retirer(siteId: string, userId: string): Promise<Resultat> {
  return agir(async (a) => `${(await retirerPour(a.org, a.acteur, exigerId(siteId, "Site"), exigerId(userId, "Compte"))).nom} ne tient plus ce magasin.`);
}

export async function reglerArticle(articleId: string, d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    if (a.sites.length === 0) throw new Error("Vous ne tenez aucun magasin.");
    const brut = texte(d, "seuil");
    const seuil = brut === "" || /^0+$/.test(brut) ? 0 : lireQuantiteSaisie(brut);
    if (seuil === null) throw new Error("Seuil illisible.");
    return `« ${await reglerArticlePour(a.org, a.acteur.userId, exigerId(articleId, "Article"), { seuil, materiel: texte(d, "nature") === "materiel" })} » réglé.`;
  });
}

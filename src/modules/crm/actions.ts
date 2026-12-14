"use server";

import { revalidatePath } from "next/cache";

import { accesCrm } from "./acces";
import {
  affaireDe,
  annulerSuiviPour,
  aujourdhuiPour,
  changerEtapePour,
  creerAffairePour,
  modifierAffairePour,
  noterEchangePour,
  planifierSuiviPour,
  poserEtiquettesPour,
  realiserSuiviPour,
  supprimerAffairePour,
  type NouvelleAffaire,
} from "./requetes";
import { LIBELLE_ETAPE, estEtape } from "./regles";

export type Resultat = { ok: true; message: string; id?: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const texte = (d: FormData, c: string): string => {
  const v = d.get(c);
  return typeof v === "string" ? v.trim() : "";
};

/** Un entier saisi au clavier : « 1 500 000 » passe. Vide = 0 ; illisible = -1, refusé plus loin. */
const nombre = (d: FormData, c: string): number => {
  const brut = texte(d, c).replace(/[\s  ]/g, "");
  if (brut === "") return 0;
  return /^\d+$/.test(brut) ? Number(brut) : -1;
};

const uuidOuNul = (d: FormData, c: string): string | null => {
  const v = texte(d, c);
  return UUID.test(v) ? v : null;
};

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Relation client", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

function rafraichir() {
  revalidatePath("/commercial", "layout");
}

async function tenter(travail: () => Promise<string>, id?: string): Promise<Resultat> {
  try {
    const message = await travail();
    rafraichir();
    return id ? { ok: true, message, id } : { ok: true, message };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

// ------------------------------------------------------------ fiche client

export async function poserEtiquettes(tiersId: string, d: FormData): Promise<Resultat> {
  const a = await accesCrm();
  if (!a.gererClients) return { ok: false, message: "Étiqueter un client demande le droit « Gérer les tiers »." };
  if (!UUID.test(tiersId)) return { ok: false, message: "Client inconnu." };
  return tenter(async () => {
    const e = await poserEtiquettesPour(a.session.organizationId, a.session.userId, tiersId, texte(d, "etiquettes"));
    return e.length ? `Étiquettes : ${e.join(", ")}.` : "Étiquettes retirées.";
  });
}

const echange = (d: FormData) => ({
  dateEchange: texte(d, "dateEchange"),
  heure: texte(d, "heure"),
  canal: texte(d, "canal"),
  objet: texte(d, "objet"),
  compteRendu: texte(d, "compteRendu"),
  affaireId: uuidOuNul(d, "affaireId"),
  responsableUserId: uuidOuNul(d, "responsableUserId"),
});

export async function noterEchange(tiersId: string, d: FormData): Promise<Resultat> {
  const a = await accesCrm();
  if (!a.noterEchanges) return { ok: false, message: "Vous ne notez pas d'échange avec les clients." };
  if (!UUID.test(tiersId)) return { ok: false, message: "Client inconnu." };
  return tenter(async () => {
    const org = a.session.organizationId;
    await noterEchangePour(org, a.session.userId, tiersId, echange(d), await aujourdhuiPour(org));
    return "Échange noté.";
  });
}

export async function planifierSuivi(tiersId: string, d: FormData): Promise<Resultat> {
  const a = await accesCrm();
  if (!a.noterEchanges) return { ok: false, message: "Vous ne planifiez pas de suivi client." };
  if (!UUID.test(tiersId)) return { ok: false, message: "Client inconnu." };
  return tenter(async () => {
    await planifierSuiviPour(a.session.organizationId, a.session.userId, tiersId, echange(d));
    return "Suivi planifié : un rappel arrivera dans la cloche le jour venu.";
  });
}

export async function realiserSuivi(echangeId: string, d: FormData): Promise<Resultat> {
  const a = await accesCrm();
  if (!a.noterEchanges) return { ok: false, message: "Vous ne notez pas d'échange avec les clients." };
  if (!UUID.test(echangeId)) return { ok: false, message: "Suivi inconnu." };
  const dateSuite = texte(d, "suiteDate");
  return tenter(async () => {
    const org = a.session.organizationId;
    await realiserSuiviPour(
      org,
      a.session.userId,
      echangeId,
      texte(d, "compteRendu"),
      await aujourdhuiPour(org),
      dateSuite ? { dateEchange: dateSuite, heure: texte(d, "suiteHeure"), canal: texte(d, "suiteCanal"), objet: texte(d, "suiteObjet") } : null,
    );
    return dateSuite ? "Compte rendu enregistré, suivi suivant planifié." : "Compte rendu enregistré.";
  });
}

export async function annulerSuivi(echangeId: string): Promise<Resultat> {
  const a = await accesCrm();
  if (!a.noterEchanges) return { ok: false, message: "Vous ne gérez pas les suivis clients." };
  if (!UUID.test(echangeId)) return { ok: false, message: "Suivi inconnu." };
  return tenter(async () => {
    await annulerSuiviPour(a.session.organizationId, a.session.userId, echangeId);
    return "Suivi annulé.";
  });
}

// ---------------------------------------------------------------- affaires

function lireAffaire(d: FormData, commercialParDefaut: string | null, superviser: boolean): NouvelleAffaire {
  const proba = texte(d, "probabilite");
  const choisi = uuidOuNul(d, "commercialId");
  return {
    titre: texte(d, "titre"),
    tiersId: uuidOuNul(d, "tiersId"),
    prospectId: uuidOuNul(d, "prospectId"),
    // Un commercial porte ses propres affaires ; la supervision les attribue.
    commercialId: superviser ? choisi : commercialParDefaut,
    montant: nombre(d, "montant"),
    etape: texte(d, "etape") || undefined,
    probabilite: proba === "" ? null : /^\d+$/.test(proba) ? Number(proba) : -1,
    dateCloturePrevue: texte(d, "dateCloturePrevue"),
    devisId: uuidOuNul(d, "devisId"),
    notes: texte(d, "notes"),
  };
}

export async function creerAffaire(d: FormData): Promise<Resultat> {
  const a = await accesCrm();
  if (!a.affaires) return { ok: false, message: "Vous n'ouvrez pas d'affaire." };
  try {
    const org = a.session.organizationId;
    const { id, numero } = await creerAffairePour(org, a.session.userId, lireAffaire(d, a.monCommercialId, a.superviser), await aujourdhuiPour(org));
    rafraichir();
    return { ok: true, message: `Affaire ${numero} ouverte.`, id };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Vérifie que la session voit l'affaire avant d'y toucher. */
async function surAffaire(affaireId: string, travail: (a: Awaited<ReturnType<typeof accesCrm>>) => Promise<string>): Promise<Resultat> {
  const a = await accesCrm();
  if (!UUID.test(affaireId)) return { ok: false, message: "Affaire inconnue." };
  const affaire = await affaireDe(a.session.organizationId, affaireId);
  if (!affaire || !a.voit(affaire)) return { ok: false, message: "Affaire introuvable." };
  return tenter(() => travail(a));
}

export async function modifierAffaire(affaireId: string, d: FormData): Promise<Resultat> {
  return surAffaire(affaireId, async (a) => {
    const avant = await affaireDe(a.session.organizationId, affaireId);
    await modifierAffairePour(a.session.organizationId, a.session.userId, affaireId, lireAffaire(d, avant?.commercialId ?? a.monCommercialId, a.superviser));
    return "Affaire modifiée.";
  });
}

export async function changerEtape(affaireId: string, vers: string, motifPerte?: string): Promise<Resultat> {
  if (!estEtape(vers)) return { ok: false, message: "Étape inconnue." };
  return surAffaire(affaireId, async (a) => {
    const e = await changerEtapePour(a.session.organizationId, a.session.userId, affaireId, vers, motifPerte);
    return `Affaire passée « ${LIBELLE_ETAPE[e]} ».`;
  });
}

export async function supprimerAffaire(affaireId: string): Promise<Resultat> {
  return surAffaire(affaireId, async (a) => {
    await supprimerAffairePour(a.session.organizationId, a.session.userId, affaireId);
    return "Affaire supprimée.";
  });
}

"use server";

import { revalidatePath } from "next/cache";

import { affaireDe, aujourdhuiPour } from "@/modules/crm/requetes";
import { maintenantPour } from "@/modules/taches/rapports";

import { accesActivite } from "./acces";
import { PIECES_PASSATION, dansLesTemps, lireObjectifs } from "./regles";
import {
  accepterPassationPour,
  cocherEtapePour,
  cloreParcoursPour,
  convertirReperePour,
  ecarterReperePour,
  enregistrerRapportPour,
  fixerObjectifsPour,
  marquerVuPour,
  modifierReperePour,
  noterActivitePour,
  ouvrirParcoursPour,
  qualifierReperePour,
  renvoyerPassationPour,
  repererChantierPour,
  repereDe,
  rouvrirReperePour,
  transmettrePassationPour,
  type SaisieRepere,
} from "./requetes";

export type Resultat = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refus = (message: string): Resultat => ({ ok: false, message });

const texte = (d: FormData, c: string): string => {
  const v = d.get(c);
  return typeof v === "string" ? v.trim() : "";
};
const uuidOuNul = (d: FormData, c: string): string | null => {
  const v = texte(d, c);
  return UUID.test(v) ? v : null;
};
/** « 1 500 000 » passe. Vide = 0 ; illisible = -1, refusé plus loin. */
const nombre = (d: FormData, c: string): number => {
  const brut = texte(d, c).replace(/\s/g, "");
  if (brut === "") return 0;
  return /^\d{1,15}$/.test(brut) ? Number(brut) : -1;
};

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Activité commerciale", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

async function tenter(travail: () => Promise<string>): Promise<Resultat> {
  try {
    const message = await travail();
    revalidatePath("/commercial", "layout");
    revalidatePath("/projets", "layout");
    return { ok: true, message };
  } catch (erreur) {
    return refus(lisible(erreur));
  }
}

// ------------------------------------------------------------------- journal

export async function noterActivite(d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  if (!a.affaires) return refus("Vous ne tenez pas de journal d'activité commerciale.");
  // Le chantier visité vient d'une seule liste : « p:<projet> » ou « r:<repéré> ».
  const [genre, chantier] = texte(d, "chantier").split(":");
  const id = chantier && UUID.test(chantier) ? chantier : null;
  return tenter(async () => {
    const org = a.session.organizationId;
    const { faite } = await noterActivitePour(
      org,
      a.session.userId,
      {
        jour: texte(d, "jour"),
        heure: texte(d, "heure"),
        canal: texte(d, "canal"),
        objet: texte(d, "objet"),
        compteRendu: texte(d, "compteRendu"),
        tiersId: uuidOuNul(d, "tiersId"),
        projetId: genre === "p" ? id : null,
        repereId: genre === "r" ? id : null,
        interlocuteur: texte(d, "interlocuteur"),
        metier: texte(d, "metier"),
      },
      await aujourdhuiPour(org),
    );
    return faite ? "Activité notée." : "Activité prévue : un rappel arrivera dans la cloche le jour venu.";
  });
}

export async function fixerObjectifs(commercialId: string, lundi: string, d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  if (!a.superviser) return refus("Les objectifs se fixent par la Gérance.");
  if (!UUID.test(commercialId)) return refus("Commercial inconnu.");
  const objectifs = lireObjectifs((cle) => d.get(cle));
  if (!objectifs) return refus("Chaque objectif est un nombre entier, de 0 à 999.");
  return tenter(async () => `Objectifs de ${await fixerObjectifsPour(a.session.organizationId, a.session.userId, commercialId, lundi, objectifs)} fixés.`);
}

// -------------------------------------------------------------------- veille

function lireRepere(d: FormData, commercialParDefaut: string | null, superviser: boolean): SaisieRepere {
  return {
    intitule: texte(d, "intitule"),
    source: texte(d, "source"),
    reference: texte(d, "reference"),
    lieu: texte(d, "lieu"),
    stade: texte(d, "stade"),
    maitreOuvrage: texte(d, "maitreOuvrage"),
    telephone: texte(d, "telephone"),
    prescripteur: texte(d, "prescripteur"),
    montantEstime: nombre(d, "montantEstime"),
    dateLimite: texte(d, "dateLimite"),
    repereLe: texte(d, "repereLe"),
    commercialId: superviser ? uuidOuNul(d, "commercialId") : commercialParDefaut,
    notes: texte(d, "notes"),
  };
}

export async function repererChantier(d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  if (!a.affaires) return refus("Vous ne tenez pas la veille des chantiers.");
  return tenter(async () => {
    const org = a.session.organizationId;
    const { numero } = await repererChantierPour(org, a.session.userId, lireRepere(d, a.monCommercialId, a.superviser), await aujourdhuiPour(org));
    return `Chantier ${numero} repéré.`;
  });
}

/** Vérifie que la session voit le chantier repéré avant d'y toucher. */
async function surRepere(id: string, travail: (a: Awaited<ReturnType<typeof accesActivite>>, commercialId: string | null) => Promise<string>): Promise<Resultat> {
  const a = await accesActivite();
  const r = UUID.test(id) ? await repereDe(a.session.organizationId, id) : null;
  if (!r || !a.voit(r)) return refus("Chantier repéré introuvable.");
  return tenter(() => travail(a, r.commercialId));
}

export async function modifierRepere(id: string, d: FormData): Promise<Resultat> {
  return surRepere(id, async (a, commercialId) => {
    await modifierReperePour(a.session.organizationId, a.session.userId, id, lireRepere(d, commercialId, a.superviser), await aujourdhuiPour(a.session.organizationId));
    return "Chantier modifié.";
  });
}

export async function qualifierRepere(id: string): Promise<Resultat> {
  return surRepere(id, async (a) => {
    await qualifierReperePour(a.session.organizationId, a.session.userId, id);
    return "Chantier qualifié.";
  });
}

export async function ecarterRepere(id: string, d: FormData): Promise<Resultat> {
  return surRepere(id, async (a) => {
    await ecarterReperePour(a.session.organizationId, a.session.userId, id, texte(d, "motif"));
    return "Chantier écarté.";
  });
}

export async function rouvrirRepere(id: string): Promise<Resultat> {
  return surRepere(id, async (a) => {
    await rouvrirReperePour(a.session.organizationId, a.session.userId, id);
    return "Chantier rouvert.";
  });
}

export async function convertirRepere(id: string, d: FormData): Promise<Resultat> {
  return surRepere(id, async (a) => {
    const org = a.session.organizationId;
    const { numero } = await convertirReperePour(org, a.session.userId, id, { tiersId: uuidOuNul(d, "tiersId"), creerClient: a.gererClients }, await aujourdhuiPour(org));
    return `Affaire ${numero} ouverte dans le pipeline.`;
  });
}

// ------------------------------------------------------------------- rapport

async function rapport(lundi: string, d: FormData, transmettre: boolean): Promise<Resultat> {
  const a = await accesActivite();
  const commercialId = a.monCommercialId;
  if (!commercialId) return refus("Votre compte n'est lié à aucun commercial : la direction vous enregistre dans « Commercial ».");
  return tenter(async () => {
    const org = a.session.organizationId;
    const instant = await maintenantPour(org);
    const aTemps = dansLesTemps(lundi, instant);
    const { numero } = await enregistrerRapportPour(
      org,
      a.session.userId,
      commercialId,
      lundi,
      { faitsMarquants: texte(d, "faitsMarquants"), difficultes: texte(d, "difficultes"), semaineProchaine: texte(d, "semaineProchaine") },
      { transmettre, aTemps, aujourdhui: instant.jour },
    );
    return transmettre ? `Rapport ${numero} transmis à la Gérance.` : "Brouillon enregistré.";
  });
}

export async function enregistrerRapport(lundi: string, d: FormData): Promise<Resultat> {
  return rapport(lundi, d, false);
}
export async function transmettreRapport(lundi: string, d: FormData): Promise<Resultat> {
  return rapport(lundi, d, true);
}

export async function marquerVu(id: string, d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  if (!a.superviser) return refus("Le rapport se vise par la Gérance.");
  if (!UUID.test(id)) return refus("Rapport inconnu.");
  return tenter(async () => {
    await marquerVuPour(a.session.organizationId, a.session.userId, id, texte(d, "commentaire"));
    return "Rapport marqué vu.";
  });
}

// --------------------------------------------------------------- intégration

export async function ouvrirParcours(d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  if (!a.superviser) return refus("Un parcours s'ouvre par la Gérance.");
  const commercialId = uuidOuNul(d, "commercialId");
  if (!commercialId) return refus("Choisissez le commercial.");
  return tenter(async () => {
    await ouvrirParcoursPour(a.session.organizationId, a.session.userId, commercialId, texte(d, "debut"));
    return "Parcours ouvert : le commercial le trouve dans son activité.";
  });
}

export async function cocherEtape(id: string, rang: number, fait: boolean): Promise<Resultat> {
  const a = await accesActivite();
  if (!UUID.test(id)) return refus("Parcours inconnu.");
  return tenter(async () => {
    const org = a.session.organizationId;
    await cocherEtapePour(org, { userId: a.session.userId, nom: a.session.nom, commercialId: a.monCommercialId, superviser: a.superviser }, id, rang, fait === true, await aujourdhuiPour(org));
    return fait ? "Étape faite." : "Étape rouverte.";
  });
}

export async function cloreParcours(id: string, d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  if (!a.superviser) return refus("Un parcours se clôt par la Gérance.");
  if (!UUID.test(id)) return refus("Parcours inconnu.");
  return tenter(async () => {
    await cloreParcoursPour(a.session.organizationId, a.session.userId, id, texte(d, "bilan"));
    return "Parcours clos.";
  });
}

// ---------------------------------------------------------------- passations

export async function transmettrePassation(affaireId: string, d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  const affaire = UUID.test(affaireId) ? await affaireDe(a.session.organizationId, affaireId) : null;
  if (!affaire || !a.voit(affaire)) return refus("Affaire introuvable.");
  return tenter(async () => {
    const org = a.session.organizationId;
    const { numero } = await transmettrePassationPour(
      org,
      a.session.userId,
      affaireId,
      {
        projetId: uuidOuNul(d, "projetId"),
        destinataireUserId: uuidOuNul(d, "destinataireUserId"),
        perimetre: texte(d, "perimetre"),
        delais: texte(d, "delais"),
        debutPrevu: texte(d, "debutPrevu"),
        finPrevue: texte(d, "finPrevue"),
        vigilance: texte(d, "vigilance"),
        contactClient: texte(d, "contactClient"),
        piecesFournies: PIECES_PASSATION.filter((_, i) => d.get(`piece_${i}`) !== null),
      },
      await aujourdhuiPour(org),
    );
    return `Dossier ${numero} transmis aux travaux.`;
  });
}

export async function accepterPassation(id: string): Promise<Resultat> {
  const a = await accesActivite();
  if (!UUID.test(id)) return refus("Dossier inconnu.");
  return tenter(async () => {
    const { code } = await accepterPassationPour(a.session.organizationId, { userId: a.session.userId, gererProjets: a.gererProjets }, id);
    return `Dossier accepté, chantier ${code} ouvert.`;
  });
}

export async function renvoyerPassation(id: string, d: FormData): Promise<Resultat> {
  const a = await accesActivite();
  if (!UUID.test(id)) return refus("Dossier inconnu.");
  return tenter(async () => {
    await renvoyerPassationPour(a.session.organizationId, { userId: a.session.userId, gererProjets: a.gererProjets }, id, texte(d, "motif"));
    return "Dossier renvoyé au commercial.";
  });
}

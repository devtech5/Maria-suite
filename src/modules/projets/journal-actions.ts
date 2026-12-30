"use server";

import { revalidatePath } from "next/cache";

import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { montantSaisi } from "@/lib/saisie-montant";
import { stockageConfigure, urlSignee } from "@/lib/stockage";
import { refusTailleFichiers } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";

import {
  PHOTOS_JOURNAL_MAX,
  ajouterPhotosJournalPour,
  annulerPresencePour,
  cheminsPhotosJournal,
  deciderJournalPour,
  enregistrerJournalPour,
  pointerArriveePour,
  pointerDepartPour,
  retirerPhotoJournalPour,
  verserPourChantier,
  type FichierPhoto,
} from "./journal";
import { accesChantier } from "./journal-acces";
import { lireFiche } from "./journal-fiche";
import { estMeteo, estModeleFiche, lireEffectif, lireMateriels } from "./journal-regles";

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

const texte = (d: FormData, c: string): string => {
  const v = d.get(c);
  return typeof v === "string" ? v.trim() : "";
};
const tous = (d: FormData, c: string): string[] => d.getAll(c).map((v) => (typeof v === "string" ? v : ""));

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 260) return message;
  console.error("Journal de chantier", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

function rafraichir(projetId: string) {
  revalidatePath(`/projets/${projetId}`, "layout");
}

// ------------------------------------------------------------------ journal

export async function enregistrerJournal(projetId: string, jour: string, d: FormData): Promise<Resultat> {
  const acces = await accesChantier(projetId);
  if (!acces) return { ok: false, message: "Projet introuvable." };
  if (!acces.rediger) return { ok: false, message: "Seule l'équipe du chantier tient son journal." };
  if (!JOUR.test(jour)) return { ok: false, message: "Jour illisible." };

  // Une saisie hors ligne ne dit pas le modèle : c'est toujours le journal.
  const modele = texte(d, "modele") || "journal";
  if (!estModeleFiche(modele)) return { ok: false, message: "Fiche inconnue." };
  const meteo = texte(d, "meteo");
  if (meteo && !estMeteo(meteo)) return { ok: false, message: "Météo inconnue." };
  const effectifs = ["effectifOuvriers", "effectifEncadrement", "effectifSousTraitants"].map((c) => lireEffectif(texte(d, c)));
  if (effectifs.some((e) => e === null)) return { ok: false, message: "Un effectif est un nombre entier de personnes." };
  const avancementBrut = texte(d, "avancement");
  const avancement = avancementBrut === "" ? null : /^\d{1,3}$/.test(avancementBrut) ? Number(avancementBrut) : NaN;
  if (avancement !== null && (Number.isNaN(avancement) || avancement > 100)) return { ok: false, message: "L'avancement est un pourcentage entier, de 0 à 100." };
  const epi = texte(d, "epiConformes");
  const materiels = lireMateriels({
    sens: tous(d, "materielSens"),
    designation: tous(d, "materielDesignation"),
    quantite: tous(d, "materielQuantite"),
    unite: tous(d, "materielUnite"),
    reference: tous(d, "materielReference"),
    ...(modele === "suivi" ? { etat: tous(d, "materielEtat"), affectation: tous(d, "materielAffectation"), observation: tous(d, "materielObservation") } : {}),
  });
  if ("erreur" in materiels) return { ok: false, message: materiels.erreur };
  // Une saisie hors ligne n'envoie pas la fiche : celle de la base est gardée.
  const fiche = d.has("fiche") ? lireFiche(texte(d, "fiche")) : undefined;
  if (fiche && "erreur" in fiche) return { ok: false, message: fiche.erreur };
  const soumettre = texte(d, "soumettre") === "1";

  try {
    await enregistrerJournalPour(
      acces.session.organizationId,
      acces.session.userId,
      projetId,
      jour,
      {
        meteo: meteo || null,
        arretIntemperies: texte(d, "arretIntemperies") === "1",
        effectifOuvriers: effectifs[0]!,
        effectifEncadrement: effectifs[1]!,
        effectifSousTraitants: effectifs[2]!,
        travauxRealises: texte(d, "travauxRealises") || null,
        avancement,
        epiConformes: epi === "oui" ? true : epi === "non" ? false : null,
        securite: texte(d, "securite") || null,
        materiels,
        incidents: texte(d, "incidents") || null,
        decisions: texte(d, "decisions") || null,
        observations: texte(d, "observations") || null,
        fiche,
      },
      soumettre,
      acces.valideurs,
      modele,
    );
    rafraichir(projetId);
    return { ok: true, message: soumettre ? "Fiche soumise au conducteur de travaux." : "Fiche enregistrée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function deciderJournal(projetId: string, journalId: string, decision: string, commentaire: string): Promise<Resultat> {
  const acces = await accesChantier(projetId);
  if (!acces || !UUID.test(journalId)) return { ok: false, message: "Projet introuvable." };
  if (!acces.valider) return { ok: false, message: "Seuls le conducteur de travaux et le chef de projet valident le journal." };
  try {
    await deciderJournalPour(acces.session.organizationId, acces.session.userId, projetId, journalId, decision, commentaire);
    rafraichir(projetId);
    return { ok: true, message: decision === "valide" ? "Page validée." : "Page renvoyée au rédacteur." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const TYPES_IMAGE = new Set(["image/jpeg", "image/png", "image/webp", "image/heic"]);

export async function ajouterPhotosJournal(projetId: string, jour: string, d: FormData): Promise<Resultat> {
  const perdu = await resoudreTeleversements(d);
  if (perdu) return { ok: false, message: perdu };
  const acces = await accesChantier(projetId);
  if (!acces) return { ok: false, message: "Projet introuvable." };
  if (!acces.rediger) return { ok: false, message: "Seule l'équipe du chantier tient son journal." };
  if (!JOUR.test(jour)) return { ok: false, message: "Jour illisible." };
  const fichiers = d.getAll("photo").filter((v): v is File => v instanceof File && v.size > 0);
  if (fichiers.length === 0) return { ok: false, message: "Choisissez au moins une photo." };
  if (!stockageConfigure()) return { ok: false, message: "Le dépôt de fichiers n'est pas configuré : les photos ne peuvent pas être enregistrées." };
  if (fichiers.length > PHOTOS_JOURNAL_MAX) return { ok: false, message: `${PHOTOS_JOURNAL_MAX} photos au plus par journée.` };
  const tropLourd = refusTailleFichiers(fichiers);
  if (tropLourd) return { ok: false, message: tropLourd };
  for (const f of fichiers) if (!TYPES_IMAGE.has(f.type)) return { ok: false, message: `« ${f.name} » : format non accepté, image seulement.` };
  try {
    const lues: FichierPhoto[] = await Promise.all(fichiers.map(async (f) => ({ nom: f.name, typeMime: f.type, contenu: await f.arrayBuffer() })));
    const n = await ajouterPhotosJournalPour(acces.session.organizationId, acces.session.userId, projetId, jour, lues, texte(d, "legende") || null);
    rafraichir(projetId);
    return { ok: true, message: n > 1 ? `${n} photos ajoutées.` : "Photo ajoutée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function retirerPhotoJournal(projetId: string, photoId: string): Promise<Resultat> {
  const acces = await accesChantier(projetId);
  if (!acces || !UUID.test(photoId)) return { ok: false, message: "Projet introuvable." };
  if (!acces.rediger) return { ok: false, message: "Seule l'équipe du chantier tient son journal." };
  try {
    await retirerPhotoJournalPour(acces.session.organizationId, acces.session.userId, projetId, photoId);
    rafraichir(projetId);
    return { ok: true, message: "Photo retirée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** URL signées des photos, demandées à l'affichage, jamais posées dans le HTML. */
export async function signerPhotosJournal(projetId: string, ids: string[]): Promise<Record<string, string>> {
  const acces = await accesChantier(projetId);
  if (!acces || !acces.voir) return {};
  const lignes = await cheminsPhotosJournal(
    acces.session.organizationId,
    projetId,
    ids.filter((i) => UUID.test(i)).slice(0, 100),
  );
  const signees = await Promise.all(lignes.map(async (l) => [l.id, await urlSignee(l.chemin, 120)] as const));
  return Object.fromEntries(signees.filter((s): s is readonly [string, string] => s[1] !== null));
}

// ----------------------------------------------------------------- pointage

export async function pointerArrivee(projetId: string, jour: string, d: FormData): Promise<Resultat> {
  const acces = await accesChantier(projetId);
  if (!acces) return { ok: false, message: "Projet introuvable." };
  if (!acces.pointer) return { ok: false, message: "Seuls le conducteur de travaux, le chef de projet ou qui saisit les pointages pointent sur ce chantier." };
  const workerId = texte(d, "workerId");
  if (!UUID.test(workerId)) return { ok: false, message: "Choisissez un intervenant." };
  if (!JOUR.test(jour)) return { ok: false, message: "Jour illisible." };
  try {
    const presenceId = texte(d, "presenceId");
    await pointerArriveePour(acces.session.organizationId, acces.session.userId, projetId, workerId, jour, texte(d, "heure"), UUID.test(presenceId) ? presenceId : undefined);
    rafraichir(projetId);
    return { ok: true, message: "Arrivée pointée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function pointerDepart(projetId: string, presenceId: string, heure: string, fraction: number): Promise<Resultat> {
  const acces = await accesChantier(projetId);
  if (!acces || !UUID.test(presenceId)) return { ok: false, message: "Projet introuvable." };
  if (!acces.pointer) return { ok: false, message: "Vous ne pointez pas sur ce chantier." };
  try {
    const { montant } = await pointerDepartPour(acces.session.organizationId, acces.session.userId, projetId, presenceId, heure, fraction);
    rafraichir(projetId);
    return { ok: true, message: montant === null ? "Départ pointé." : `Départ pointé : ${fmt(montant)} ${symboleCourt()} engagés.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function annulerPresence(projetId: string, presenceId: string, motif: string): Promise<Resultat> {
  const acces = await accesChantier(projetId);
  if (!acces || !UUID.test(presenceId)) return { ok: false, message: "Projet introuvable." };
  if (!acces.pointer) return { ok: false, message: "Vous ne pointez pas sur ce chantier." };
  try {
    await annulerPresencePour(acces.session.organizationId, acces.session.userId, projetId, presenceId, motif);
    rafraichir(projetId);
    return { ok: true, message: "Présence annulée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const MOYENS = new Set(["especes", "mobile_money", "banque", "carte"]);

export async function verserIntervenant(projetId: string, d: FormData): Promise<Resultat> {
  const acces = await accesChantier(projetId);
  if (!acces) return { ok: false, message: "Projet introuvable." };
  if (!acces.regler) return { ok: false, message: "Vous ne réglez pas les intervenants." };
  const workerId = texte(d, "workerId");
  if (!UUID.test(workerId)) return { ok: false, message: "Choisissez un intervenant." };
  const montant = montantSaisi(texte(d, "montant"));
  if (!montant || montant <= 0 || montant > 999_999_999_999) return { ok: false, message: "Indiquez le montant versé." };
  const moyen = texte(d, "moyen") || "especes";
  if (!MOYENS.has(moyen)) return { ok: false, message: "Moyen de paiement inconnu." };
  try {
    const { numero, ecriture } = await verserPourChantier(acces.session.organizationId, acces.session.userId, projetId, {
      workerId,
      montant,
      moyen: moyen as "especes" | "mobile_money" | "banque" | "carte",
      reference: texte(d, "reference") || null,
      avance: texte(d, "avance") === "1",
    });
    rafraichir(projetId);
    revalidatePath("/rh", "layout");
    revalidatePath("/comptabilite", "layout");
    return { ok: true, message: `Bon ${numero} enregistré, écriture ${ecriture}.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

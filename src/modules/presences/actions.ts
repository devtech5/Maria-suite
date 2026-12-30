"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut, refusDroit } from "@/lib/droits/garde";
import { newId } from "@/lib/ids";
import { cheminDe, deposer, supprimer as supprimerFichier, urlSignee } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { notifier } from "@/modules/communication/notifications";
import { compteDuSuperieur, equipeDe } from "@/modules/personnes/equipe";

import { NATURES_CONGE, formatJours, heureValide, jourLocal, type NatureConge } from "./calcul";
import {
  ajouterFeriePour,
  ajusterSoldePour,
  annulerCongePour,
  annulerPermissionPour,
  deciderCongePour,
  deciderPermissionPour,
  demanderCongePour,
  demanderPermissionPour,
  enregistrerReglagesPour,
  poserHorairePour,
  retirerHorairePour,
  modifierCongePour,
  modifierPermissionPour,
  modifierPointagePour,
  pointerDepartPour,
  pointerManuellementPour,
  proposerFeriesPour,
  reglagesDe,
  retirerFeriePour,
  salarieDuCompte,
  supprimerCongePour,
  supprimerPermissionPour,
  supprimerPointagePour,
} from "./creation";
import { formatDuree, GENRES_PERMISSION, MOTIFS_PERMISSION, TRAITEMENTS_PERMISSION, valide as dansListe } from "./permissions";
import { soldesConges } from "./requetes";
import { conges, demandesPermission } from "./schema";
import { employees } from "@/modules/personnes/schema";

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

function texte(d: FormData, champ: string): string | null {
  const v = d.get(champ);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Présences", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

function revalider() {
  revalidatePath("/presences", "layout");
}

/** Accorde les congés et permissions de ce collaborateur : le droit pour toute l'entreprise, ou l'organigramme pour son équipe. */
async function accordePour(s: { organizationId: string; userId: string }, employeeId: string): Promise<boolean> {
  return (await peut("conges.valider")) || (await equipeDe(s.organizationId, s.userId)).fiches.has(employeeId);
}

/** Prévient ceux qui peuvent décider : le supérieur dans l'organigramme, et qui accorde pour toute l'entreprise. */
async function prevenirDecideurs(s: { organizationId: string; userId: string }, employeeId: string, message: Parameters<typeof notifier>[2]): Promise<void> {
  const [superieur, ayants, fiche] = await Promise.all([
    compteDuSuperieur(s.organizationId, employeeId),
    utilisateursAyantDroit(s.organizationId, "conges.valider"),
    db.select({ userId: employees.userId }).from(employees).where(and(eq(employees.id, employeeId), eq(employees.organizationId, s.organizationId))),
  ]);
  const destinataires = new Set([...(superieur ? [superieur] : []), ...ayants]);
  // Ni celui qui demande, ni l'intéressé quand un autre a saisi pour lui.
  for (const exclu of [s.userId, fiche[0]?.userId]) if (exclu) destinataires.delete(exclu);
  if (destinataires.size > 0) await notifier(s.organizationId, [...destinataires], message);
}

async function aujourdhuiDe(organizationId: string): Promise<string> {
  const r = await reglagesDe(organizationId);
  return jourLocal(new Date(), r.fuseau);
}

// --------------------------------------------------------------- pointage

export async function pointerMonDepart(): Promise<Resultat> {
  const s = await exigerEntreprise();
  try {
    await pointerDepartPour(s.organizationId, s.userId);
    revalider();
    return { ok: true, message: "Départ pointé. Bonne soirée !" };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

export async function pointerSalarie(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const employeeId = texte(d, "employeeId") ?? "";
  const jour = texte(d, "jour") ?? "";
  const arrivee = texte(d, "arrivee") ?? "";
  const depart = texte(d, "depart");
  if (!UUID.test(employeeId)) return { ok: false, message: "Choisissez le collaborateur." };
  if (!DATE_ISO.test(jour)) return { ok: false, message: "Date invalide." };
  if (!heureValide(arrivee)) return { ok: false, message: "Heure d'arrivée au format HH:MM." };
  try {
    await pointerManuellementPour(s.organizationId, s.userId, { employeeId, jour, arrivee, depart, motif: texte(d, "motif") ?? "" });
    revalider();
    return { ok: true, message: "Présence enregistrée." };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/**
 * Saisit toute une journée d'un coup, depuis le cahier de présence : pour
 * chaque collaborateur, une heure d'arrivée (vide : rien n'est touché) et une
 * heure de départ. Même règle que le pointage à la main, ligne par ligne :
 * une journée déjà pointée est corrigée, et le motif va au journal.
 */
export async function pointerJournee(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const jour = texte(d, "jour") ?? "";
  const motif = texte(d, "motif") ?? "";
  if (!DATE_ISO.test(jour)) return { ok: false, message: "Date invalide." };
  if (motif.length < 3) return { ok: false, message: "Indiquez le motif : reprise du cahier de présence, oubli…" };
  if (jour > (await aujourdhuiDe(s.organizationId))) return { ok: false, message: "On ne pointe pas un jour à venir." };

  const lignes: { employeeId: string; nom: string; arrivee: string; depart: string | null }[] = [];
  for (const [cle, valeur] of d.entries()) {
    const m = /^arrivee_(.+)$/.exec(cle);
    if (!m || typeof valeur !== "string" || valeur.trim() === "") continue;
    const employeeId = m[1];
    if (!UUID.test(employeeId)) continue;
    const nom = texte(d, `nom_${employeeId}`) ?? "un collaborateur";
    const arrivee = valeur.trim();
    const depart = texte(d, `depart_${employeeId}`);
    if (!heureValide(arrivee) || (depart && !heureValide(depart))) return { ok: false, message: `${nom} : heure au format HH:MM.` };
    if (depart && depart < arrivee) return { ok: false, message: `${nom} : le départ ne peut pas précéder l'arrivée.` };
    lignes.push({ employeeId, nom, arrivee, depart });
  }
  if (lignes.length === 0) return { ok: false, message: "Aucune heure d'arrivée saisie." };

  let faits = 0;
  for (const l of lignes) {
    try {
      await pointerManuellementPour(s.organizationId, s.userId, { employeeId: l.employeeId, jour, arrivee: l.arrivee, depart: l.depart, motif });
      faits++;
    } catch (e) {
      revalider();
      return { ok: false, message: `${faits} présence(s) enregistrée(s) ; arrêt sur ${l.nom} : ${lisible(e)}` };
    }
  }
  revalider();
  return { ok: true, message: `${faits} présence${faits > 1 ? "s" : ""} du ${jour.split("-").reverse().join("/")} enregistrée${faits > 1 ? "s" : ""}.` };
}

/**
 * Corrige un pointage : arrivée, départ, motif. Droit
 * « presences.pointage.administrer » ; la personne pointée est prévenue.
 */
export async function modifierPointage(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.pointage.administrer");
  if (refus) return { ok: false, message: refus.erreur };
  const id = texte(d, "id") ?? "";
  if (!UUID.test(id)) return { ok: false, message: "Pointage introuvable." };
  try {
    const p = await modifierPointagePour(s.organizationId, s.userId, id, { arrivee: texte(d, "arrivee") ?? "", depart: texte(d, "depart"), motif: texte(d, "motif") ?? "" });
    const jour = p.jour.split("-").reverse().join("/");
    if (p.userIdPointe && p.userIdPointe !== s.userId) {
      await notifier(s.organizationId, [p.userIdPointe], { categorie: "presence", titre: `Pointage du ${jour} corrigé`, corps: "Votre responsable a corrigé vos heures de ce jour.", lien: "/presences" });
    }
    revalider();
    return { ok: true, message: `Pointage de ${p.nom} du ${jour} corrigé.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/** Met un pointage à la corbeille, motif obligatoire. Droit « presences.pointage.administrer ». */
export async function supprimerPointage(id: string, motif: string): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.pointage.administrer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(id)) return { ok: false, message: "Pointage introuvable." };
  try {
    const p = await supprimerPointagePour(s.organizationId, s.userId, id, (motif ?? "").slice(0, 300));
    const jour = p.jour.split("-").reverse().join("/");
    if (p.userIdPointe && p.userIdPointe !== s.userId) {
      await notifier(s.organizationId, [p.userIdPointe], { categorie: "presence", titre: `Pointage du ${jour} supprimé`, corps: motif.trim(), lien: "/presences" });
    }
    revalider();
    return { ok: true, message: `Pointage de ${p.nom} du ${jour} supprimé.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

// --------------------------------------------------------------- réglages

const schemaReglages = z.object({
  pointageAuto: z.boolean(),
  toleranceMinutes: z.number().int("Tolérance en minutes entières.").min(0).max(240),
  joursTravailles: z.array(z.number().int().min(1).max(7)).min(1, "Cochez au moins un jour travaillé."),
  congesCentiemesParMois: z.number().int().min(0).max(1000, "Plus de 10 jours par mois : vérifiez la saisie."),
  decompte: z.enum(["ouvrables", "ouvres"]),
});

export async function enregistrerReglages(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const taux = Number(String(d.get("joursParMois") ?? "").replace(",", "."));
  const analyse = schemaReglages.safeParse({
    pointageAuto: d.get("pointageAuto") === "on",
    toleranceMinutes: Number(texte(d, "toleranceMinutes") ?? "0"),
    joursTravailles: d.getAll("joursTravailles").map(Number),
    // Saisie en jours (2,2) ; stockage en centièmes entiers (220).
    congesCentiemesParMois: Number.isFinite(taux) ? Math.round(taux * 100) : NaN,
    decompte: d.get("decompte"),
  });
  if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
  try {
    await enregistrerReglagesPour(s.organizationId, s.userId, analyse.data, d.get("atteste") === "on");
    revalider();
    return { ok: true, message: "Réglages enregistrés." };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

export async function poserHoraire(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const des = texte(d, "des") ?? "";
  if (!DATE_ISO.test(des)) return { ok: false, message: "Date invalide." };
  try {
    await poserHorairePour(s.organizationId, s.userId, {
      des,
      heureArrivee: texte(d, "heureArrivee") ?? "",
      heureDepart: texte(d, "heureDepart") ?? "",
      pauseDebut: texte(d, "pauseDebut") || null,
      pauseFin: texte(d, "pauseFin") || null,
    });
    revalider();
    return { ok: true, message: "Horaires enregistrés." };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

export async function retirerHoraire(des: string): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!DATE_ISO.test(des)) return { ok: false, message: "Date invalide." };
  try {
    await retirerHorairePour(s.organizationId, s.userId, des);
    revalider();
    return { ok: true, message: "Horaires retirés." };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

export async function ajouterFerie(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const jour = texte(d, "jour") ?? "";
  const libelle = texte(d, "libelle") ?? "";
  if (!DATE_ISO.test(jour)) return { ok: false, message: "Date invalide." };
  if (libelle.length < 2) return { ok: false, message: "Nommez le jour férié : Tabaski, Korité…" };
  try {
    await ajouterFeriePour(s.organizationId, s.userId, jour, libelle.slice(0, 80));
    revalider();
    return { ok: true, message: `${libelle} ajouté.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

export async function retirerFerie(id: string): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(id)) return { ok: false, message: "Jour férié introuvable." };
  try {
    await retirerFeriePour(s.organizationId, s.userId, id);
    revalider();
    return { ok: true, message: "Jour férié retiré." };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

export async function proposerFeries(annee: number): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("presences.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) return { ok: false, message: "Année invalide." };
  try {
    const n = await proposerFeriesPour(s.organizationId, s.userId, annee);
    revalider();
    return n > 0
      ? { ok: true, message: `${n} jour(s) férié(s) ajouté(s) pour ${annee}. Ajoutez les fêtes musulmanes dès leur annonce.` }
      : { ok: true, message: "Rien à ajouter : les fériés connus de l'année sont déjà posés." };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

// ----------------------------------------------------------------- congés

const NATURES = Object.keys(NATURES_CONGE) as [NatureConge, ...NatureConge[]];

/**
 * Demande pour soi (droit « demander »), ou saisie pour un collaborateur par un
 * responsable (droit « accorder »), qui vaut accord immédiat.
 */
export async function demanderConge(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const nature = d.get("nature");
  const debut = texte(d, "debut") ?? "";
  const fin = texte(d, "fin") ?? debut;
  if (!NATURES.includes(nature as NatureConge)) return { ok: false, message: "Choisissez la nature du congé." };
  if (!DATE_ISO.test(debut) || !DATE_ISO.test(fin)) return { ok: false, message: "Dates invalides." };

  const cible = texte(d, "employeeId");
  const moi = await salarieDuCompte(s.organizationId, s.userId);
  const pourAutrui = Boolean(cible && cible !== moi?.id);
  const employeeId = pourAutrui ? cible! : moi?.id;
  const accorder = pourAutrui && UUID.test(cible!) && (await accordePour(s, cible!));
  // Qui administre les congés sans les accorder (la réception) saisit une demande : un responsable la décide.
  const refus = accorder ? null : await refusDroit(pourAutrui ? "conges.administrer" : "conges.demander");
  if (refus) return { ok: false, message: refus.erreur };
  if (!employeeId || !UUID.test(employeeId)) return { ok: false, message: "Votre compte n'est rattaché à aucune fiche collaborateur : demandez à votre responsable de le faire." };

  const aujourdhui = await aujourdhuiDe(s.organizationId);
  if (!pourAutrui && debut < aujourdhui && nature === "paye") return { ok: false, message: "Un congé payé se demande à l'avance. Pour une absence passée, voyez votre responsable." };

  // Justificatif facultatif : certificat médical, acte de naissance…
  let justificatif: string | null = null;
  const perdu = await resoudreTeleversements(d);
  if (perdu) return { ok: false, message: perdu };
  const fichier = d.get("justificatif");
  if (fichier instanceof File && fichier.size > 0) {
    const tropLourd = refusTailleFichier(fichier.name, fichier.size);
    if (tropLourd) return { ok: false, message: tropLourd };
    const extension = fichier.name.split(".").pop() ?? "";
    const depot = await deposer({ chemin: cheminDe(s.organizationId, newId(), extension), contenu: await fichier.arrayBuffer(), typeMime: fichier.type || "application/octet-stream" });
    if (!depot.ok) return { ok: false, message: depot.raison };
    justificatif = depot.chemin;
  }

  try {
    const r = await reglagesDe(s.organizationId);
    const [solde] = await soldesConges(s.organizationId, r, aujourdhui, [employeeId]);
    const cree = await demanderCongePour(
      s.organizationId,
      s.userId,
      { employeeId, nature: nature as NatureConge, debut, fin, debutDemi: d.get("debutDemi") === "on", finDemi: d.get("finDemi") === "on", motif: texte(d, "motif"), justificatif },
      { accorder, soldeApresDemandes: solde?.apresDemandes },
    );
    if (!accorder) {
      await prevenirDecideurs(
        s,
        employeeId,
        { categorie: "conge", titre: `Demande de congé : ${cree.salarie}`, corps: `${NATURES_CONGE[nature as NatureConge].libelle}, du ${debut} au ${fin} (${formatJours(cree.jours)}). ${cree.numero}.`, lien: "/presences/conges" },
      );
    }
    revalider();
    return { ok: true, message: accorder ? `${cree.numero} saisi et accordé (${formatJours(cree.jours)}).` : pourAutrui ? `${cree.numero} saisi (${formatJours(cree.jours)}). Le responsable est prévenu et décide.` : `${cree.numero} envoyé (${formatJours(cree.jours)}). Vous serez prévenu de la décision.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

const HORS_EQUIPE = "Cette demande ne vient pas de votre équipe : son responsable la décide.";

/** Le collaborateur d'un congé, ou une chaîne vide : elle n'est dans aucune équipe. */
async function salarieDuConge(organizationId: string, id: string): Promise<string> {
  const [c] = await db.select({ employeeId: conges.employeeId }).from(conges).where(and(eq(conges.id, id), eq(conges.organizationId, organizationId), isNull(conges.deletedAt)));
  return c?.employeeId ?? "";
}

async function salarieDeLaPermission(organizationId: string, id: string): Promise<string> {
  const [p] = await db.select({ employeeId: demandesPermission.employeeId }).from(demandesPermission).where(and(eq(demandesPermission.id, id), eq(demandesPermission.organizationId, organizationId), isNull(demandesPermission.deletedAt)));
  return p?.employeeId ?? "";
}

export async function deciderConge(id: string, decision: "approuve" | "refuse", commentaire: string | null): Promise<Resultat> {
  const s = await exigerEntreprise();
  if (!UUID.test(id) || (decision !== "approuve" && decision !== "refuse")) return { ok: false, message: "Demande introuvable." };
  if (!(await accordePour(s, await salarieDuConge(s.organizationId, id)))) return { ok: false, message: HORS_EQUIPE };
  try {
    const c = await deciderCongePour(s.organizationId, s.userId, id, decision, commentaire?.slice(0, 500) ?? null);
    const destinataires = [c.salarieUserId, c.demandeur].filter((u): u is string => Boolean(u) && u !== s.userId);
    await notifier(s.organizationId, destinataires, {
      categorie: "conge",
      titre: decision === "approuve" ? `Congé accordé : ${c.numero}` : `Congé refusé : ${c.numero}`,
      corps: commentaire?.trim() || null,
      lien: "/presences/conges",
    });
    revalider();
    return { ok: true, message: decision === "approuve" ? `${c.numero} accordé à ${c.nom}.` : `${c.numero} refusé.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/** Qui accorde pour ce collaborateur, ou qui administre les congés, annule son congé en cours. */
async function responsableConges(s: { organizationId: string; userId: string }, id: string): Promise<boolean> {
  return (await peut("conges.administrer")) || (await accordePour(s, await salarieDuConge(s.organizationId, id)));
}

export async function annulerConge(id: string): Promise<Resultat> {
  const s = await exigerEntreprise();
  if (!UUID.test(id)) return { ok: false, message: "Congé introuvable." };
  const responsable = await responsableConges(s, id);
  if (!responsable) {
    const refus = await refusDroit("conges.demander");
    if (refus) return { ok: false, message: refus.erreur };
  }
  try {
    const c = await annulerCongePour(s.organizationId, s.userId, id, responsable, await aujourdhuiDe(s.organizationId));
    if (c.salarieUserId && c.salarieUserId !== s.userId) {
      await notifier(s.organizationId, [c.salarieUserId], { categorie: "conge", titre: `Congé annulé : ${c.numero}`, corps: "Votre responsable a annulé ce congé.", lien: "/presences/conges" });
    }
    revalider();
    return { ok: true, message: `${c.numero} annulé.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/**
 * Corrige un congé en cours, même accordé ou entamé : droit
 * « conges.administrer ». Le collaborateur est prévenu.
 */
export async function modifierConge(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("conges.administrer");
  if (refus) return { ok: false, message: refus.erreur };
  const id = texte(d, "id") ?? "";
  if (!UUID.test(id)) return { ok: false, message: "Congé introuvable." };
  const nature = d.get("nature");
  const debut = texte(d, "debut") ?? "";
  const fin = texte(d, "fin") ?? debut;
  if (!NATURES.includes(nature as NatureConge)) return { ok: false, message: "Choisissez la nature du congé." };
  if (!DATE_ISO.test(debut) || !DATE_ISO.test(fin)) return { ok: false, message: "Dates invalides." };

  const justificatif = await deposerJustificatif(s.organizationId, d);
  if (!justificatif.ok) return { ok: false, message: justificatif.message };

  try {
    const c = await modifierCongePour(s.organizationId, s.userId, id, {
      nature: nature as NatureConge,
      debut,
      fin,
      debutDemi: d.get("debutDemi") === "on",
      finDemi: d.get("finDemi") === "on",
      motif: texte(d, "motif")?.slice(0, 300) ?? null,
      justificatif: justificatif.chemin,
    });
    // L'ancien justificatif n'est plus désigné par aucune ligne : il quitte le dépôt.
    if (c.ancienJustificatif) await supprimerFichier(c.ancienJustificatif).catch(() => false);
    if (c.salarieUserId && c.salarieUserId !== s.userId) {
      await notifier(s.organizationId, [c.salarieUserId], { categorie: "conge", titre: `Congé modifié : ${c.numero}`, corps: "Votre responsable a corrigé ce congé : relisez-le.", lien: "/presences/conges" });
    }
    revalider();
    return { ok: true, message: `${c.numero} modifié (${formatJours(c.jours)}).` };
  } catch (e) {
    // Le nouveau fichier déposé n'est désigné par rien : il repart.
    if (justificatif.chemin) await supprimerFichier(justificatif.chemin).catch(() => false);
    return { ok: false, message: lisible(e) };
  }
}

/**
 * Met un congé à la corbeille, quel que soit son statut : droit
 * « conges.administrer ». Il sort des listes, du registre, du planning, des
 * soldes et des prochaines paies ; la console des données le restaure.
 */
export async function supprimerConge(id: string): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("conges.administrer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(id)) return { ok: false, message: "Congé introuvable." };
  try {
    const c = await supprimerCongePour(s.organizationId, s.userId, id);
    if (c.salarieUserId && c.salarieUserId !== s.userId && c.statut !== "annule") {
      await notifier(s.organizationId, [c.salarieUserId], { categorie: "conge", titre: `Congé supprimé : ${c.numero}`, corps: "Votre responsable a supprimé ce congé.", lien: "/presences/conges" });
    }
    revalider();
    return { ok: true, message: `${c.numero} supprimé.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/** URL signée du justificatif, demandée au clic : le collaborateur concerné ou un responsable. */
export async function ouvrirJustificatif(id: string): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const s = await exigerEntreprise();
  if (!UUID.test(id)) return { ok: false, message: "Congé introuvable." };
  const [c] = await db
    .select({ justificatif: conges.justificatif, salarieUserId: employees.userId })
    .from(conges)
    .innerJoin(employees, eq(employees.id, conges.employeeId))
    .where(and(eq(conges.id, id), eq(conges.organizationId, s.organizationId), isNull(conges.deletedAt)));
  if (!c?.justificatif) return { ok: false, message: "Aucun justificatif joint." };
  if (c.salarieUserId !== s.userId && !(await responsableConges(s, id))) return { ok: false, message: "Ce justificatif ne vous est pas destiné." };
  const url = await urlSignee(c.justificatif);
  return url ? { ok: true, url } : { ok: false, message: "Le dépôt de fichiers ne répond pas." };
}

export async function ajusterSolde(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("conges.valider");
  if (refus) return { ok: false, message: refus.erreur };
  const employeeId = texte(d, "employeeId") ?? "";
  const jour = texte(d, "jour") ?? "";
  const motif = d.get("motif");
  const jours = Number(String(d.get("jours") ?? "").replace(",", "."));
  if (!UUID.test(employeeId)) return { ok: false, message: "Choisissez le collaborateur." };
  if (!DATE_ISO.test(jour)) return { ok: false, message: "Date invalide." };
  if (motif !== "reprise" && motif !== "majoration" && motif !== "correction") return { ok: false, message: "Choisissez le type d'ajustement." };
  if (!Number.isFinite(jours) || Math.abs(jours) > 1000) return { ok: false, message: "Nombre de jours invalide." };
  try {
    await ajusterSoldePour(s.organizationId, s.userId, { employeeId, jour, motif, centiemes: Math.round(jours * 100), note: texte(d, "note") });
    revalider();
    return { ok: true, message: motif === "reprise" ? "Solde repris : le décompte repart de cette date." : "Solde ajusté." };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

// ------------------------------------------------------ permissions et absences

/** Dépose un justificatif joint au formulaire ; `null` sans fichier. */
async function deposerJustificatif(organizationId: string, d: FormData): Promise<{ ok: true; chemin: string | null } | { ok: false; message: string }> {
  const perdu = await resoudreTeleversements(d);
  if (perdu) return { ok: false, message: perdu };
  const fichier = d.get("justificatif");
  if (!(fichier instanceof File) || fichier.size === 0) return { ok: true, chemin: null };
  const tropLourd = refusTailleFichier(fichier.name, fichier.size);
  if (tropLourd) return { ok: false, message: tropLourd };
  const extension = fichier.name.split(".").pop() ?? "";
  const depot = await deposer({ chemin: cheminDe(organizationId, newId(), extension), contenu: await fichier.arrayBuffer(), typeMime: fichier.type || "application/octet-stream" });
  return depot.ok ? { ok: true, chemin: depot.chemin } : { ok: false, message: depot.raison };
}

/**
 * Demande pour soi (droit « conges.demander »), ou saisie pour un collaborateur par
 * un responsable (droit « conges.valider »), accordée d'office avec son traitement.
 */
export async function demanderPermission(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const genre = d.get("genre");
  const motif = d.get("motif");
  const debut = texte(d, "debut") ?? "";
  const fin = genre === "heures" ? debut : (texte(d, "fin") ?? debut);
  if (!dansListe(GENRES_PERMISSION, genre)) return { ok: false, message: "Choisissez : permission de quelques heures, ou absence." };
  if (!dansListe(MOTIFS_PERMISSION, motif)) return { ok: false, message: "Choisissez le motif." };
  if (!DATE_ISO.test(debut) || !DATE_ISO.test(fin)) return { ok: false, message: "Dates invalides." };
  const precision = texte(d, "precision")?.slice(0, 300) ?? null;
  if (motif === "autre" && !precision) return { ok: false, message: "Précisez le motif." };

  const cible = texte(d, "employeeId");
  const moi = await salarieDuCompte(s.organizationId, s.userId);
  const pourAutrui = Boolean(cible && cible !== moi?.id);
  const employeeId = pourAutrui ? cible! : moi?.id;
  const accorder = pourAutrui && UUID.test(cible!) && (await accordePour(s, cible!));
  const refus = accorder ? null : await refusDroit(pourAutrui ? "conges.permission.administrer" : "conges.demander");
  if (refus) return { ok: false, message: refus.erreur };
  if (!employeeId || !UUID.test(employeeId)) return { ok: false, message: "Votre compte n'est rattaché à aucune fiche collaborateur : demandez à votre responsable de le faire." };

  const traitement = d.get("traitement");
  if (accorder && !dansListe(TRAITEMENTS_PERMISSION, traitement)) return { ok: false, message: "Choisissez comment ce temps est traité." };

  const justificatif = await deposerJustificatif(s.organizationId, d);
  if (!justificatif.ok) return { ok: false, message: justificatif.message };

  try {
    const cree = await demanderPermissionPour(
      s.organizationId,
      s.userId,
      { employeeId, genre, debut, fin, heureDebut: texte(d, "heureDebut"), heureFin: texte(d, "heureFin"), motif, precision, justificatif: justificatif.chemin },
      { aujourdhui: await aujourdhuiDe(s.organizationId), accorder: accorder ? (traitement as keyof typeof TRAITEMENTS_PERMISSION) : null },
    );
    const duree = genre === "heures" ? `le ${debut}, ${formatDuree(cree.minutes)}` : `du ${debut} au ${fin} (${formatJours(cree.jours)})`;
    if (!accorder) {
      await prevenirDecideurs(
        s,
        employeeId,
        { categorie: "conge", titre: `Demande de permission : ${cree.salarie}`, corps: `${MOTIFS_PERMISSION[motif]}, ${duree}. ${cree.numero}.`, lien: "/presences/permissions" },
      );
    }
    revalider();
    return { ok: true, message: accorder ? `${cree.numero} saisie et accordée.` : pourAutrui ? `${cree.numero} saisie (${duree}). Le responsable est prévenu et décide.` : `${cree.numero} envoyée (${duree}). Vous serez prévenu de la décision.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

export async function deciderPermission(id: string, decision: "approuve" | "refuse", traitement: string | null, commentaire: string | null): Promise<Resultat> {
  const s = await exigerEntreprise();
  if (!UUID.test(id) || (decision !== "approuve" && decision !== "refuse")) return { ok: false, message: "Demande introuvable." };
  if (!(await accordePour(s, await salarieDeLaPermission(s.organizationId, id)))) return { ok: false, message: HORS_EQUIPE };
  const retenu = decision === "approuve" && dansListe(TRAITEMENTS_PERMISSION, traitement) ? traitement : null;
  try {
    const p = await deciderPermissionPour(s.organizationId, s.userId, id, decision, retenu, commentaire?.slice(0, 500) ?? null);
    const destinataires = [p.salarieUserId, p.demandeur].filter((u): u is string => Boolean(u) && u !== s.userId);
    await notifier(s.organizationId, [...new Set(destinataires)], {
      categorie: "conge",
      titre: decision === "approuve" ? `Permission accordée : ${p.numero}` : `Permission refusée : ${p.numero}`,
      corps: decision === "approuve" ? `${TRAITEMENTS_PERMISSION[retenu!]}.${commentaire?.trim() ? ` ${commentaire.trim()}` : ""}` : commentaire?.trim() || null,
      lien: "/presences/permissions",
    });
    revalider();
    return { ok: true, message: decision === "approuve" ? `${p.numero} accordée à ${p.nom}.` : `${p.numero} refusée.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/** Qui accorde pour ce collaborateur, ou qui administre les permissions, annule sa demande en cours. */
async function responsablePermissions(s: { organizationId: string; userId: string }, id: string): Promise<boolean> {
  return (await peut("conges.permission.administrer")) || (await accordePour(s, await salarieDeLaPermission(s.organizationId, id)));
}

export async function annulerPermission(id: string): Promise<Resultat> {
  const s = await exigerEntreprise();
  if (!UUID.test(id)) return { ok: false, message: "Demande introuvable." };
  const responsable = await responsablePermissions(s, id);
  if (!responsable) {
    const refus = await refusDroit("conges.demander");
    if (refus) return { ok: false, message: refus.erreur };
  }
  try {
    const p = await annulerPermissionPour(s.organizationId, s.userId, id, responsable, await aujourdhuiDe(s.organizationId));
    if (p.salarieUserId && p.salarieUserId !== s.userId) {
      await notifier(s.organizationId, [p.salarieUserId], { categorie: "conge", titre: `Permission annulée : ${p.numero}`, corps: "Votre responsable a annulé cette demande.", lien: "/presences/permissions" });
    }
    revalider();
    return { ok: true, message: `${p.numero} annulée.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/**
 * Corrige une demande en cours, même accordée ou entamée : droit
 * « conges.permission.administrer ». Le collaborateur est prévenu.
 */
export async function modifierPermission(d: FormData): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("conges.permission.administrer");
  if (refus) return { ok: false, message: refus.erreur };
  const id = texte(d, "id") ?? "";
  if (!UUID.test(id)) return { ok: false, message: "Demande introuvable." };
  const genre = d.get("genre");
  const motif = d.get("motif");
  const debut = texte(d, "debut") ?? "";
  const fin = genre === "heures" ? debut : (texte(d, "fin") ?? debut);
  if (!dansListe(GENRES_PERMISSION, genre)) return { ok: false, message: "Choisissez : permission de quelques heures, ou absence." };
  if (!dansListe(MOTIFS_PERMISSION, motif)) return { ok: false, message: "Choisissez le motif." };
  if (!DATE_ISO.test(debut) || !DATE_ISO.test(fin)) return { ok: false, message: "Dates invalides." };
  const precision = texte(d, "precision")?.slice(0, 300) ?? null;
  if (motif === "autre" && !precision) return { ok: false, message: "Précisez le motif." };
  const traitement = d.get("traitement");

  const justificatif = await deposerJustificatif(s.organizationId, d);
  if (!justificatif.ok) return { ok: false, message: justificatif.message };

  try {
    const p = await modifierPermissionPour(s.organizationId, s.userId, id, {
      genre,
      debut,
      fin,
      heureDebut: texte(d, "heureDebut"),
      heureFin: texte(d, "heureFin"),
      motif,
      precision,
      traitement: dansListe(TRAITEMENTS_PERMISSION, traitement) ? traitement : null,
      justificatif: justificatif.chemin,
    });
    // L'ancien justificatif n'est plus désigné par aucune ligne : il quitte le dépôt.
    if (p.ancienJustificatif) await supprimerFichier(p.ancienJustificatif).catch(() => false);
    if (p.salarieUserId && p.salarieUserId !== s.userId) {
      await notifier(s.organizationId, [p.salarieUserId], { categorie: "conge", titre: `Permission modifiée : ${p.numero}`, corps: "Votre responsable a corrigé cette demande : relisez-la.", lien: "/presences/permissions" });
    }
    revalider();
    return { ok: true, message: `${p.numero} modifiée.` };
  } catch (e) {
    // Le nouveau fichier déposé n'est désigné par rien : il repart.
    if (justificatif.chemin) await supprimerFichier(justificatif.chemin).catch(() => false);
    return { ok: false, message: lisible(e) };
  }
}

/**
 * Met une demande à la corbeille, quel que soit son statut : droit
 * « conges.permission.administrer ». Elle sort des listes, du registre et des
 * soldes ; la console des données la restaure.
 */
export async function supprimerPermission(id: string): Promise<Resultat> {
  const s = await exigerEntreprise();
  const refus = await refusDroit("conges.permission.administrer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(id)) return { ok: false, message: "Demande introuvable." };
  try {
    const p = await supprimerPermissionPour(s.organizationId, s.userId, id);
    if (p.salarieUserId && p.salarieUserId !== s.userId && p.statut !== "annule") {
      await notifier(s.organizationId, [p.salarieUserId], { categorie: "conge", titre: `Permission supprimée : ${p.numero}`, corps: "Votre responsable a supprimé cette demande.", lien: "/presences/permissions" });
    }
    revalider();
    return { ok: true, message: `${p.numero} supprimée.` };
  } catch (e) {
    return { ok: false, message: lisible(e) };
  }
}

/** URL signée du justificatif d'une permission : le collaborateur concerné ou un responsable. */
export async function ouvrirJustificatifPermission(id: string): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const s = await exigerEntreprise();
  if (!UUID.test(id)) return { ok: false, message: "Demande introuvable." };
  const [p] = await db
    .select({ justificatif: demandesPermission.justificatif, salarieUserId: employees.userId })
    .from(demandesPermission)
    .innerJoin(employees, eq(employees.id, demandesPermission.employeeId))
    .where(and(eq(demandesPermission.id, id), eq(demandesPermission.organizationId, s.organizationId), isNull(demandesPermission.deletedAt)));
  if (!p?.justificatif) return { ok: false, message: "Aucun justificatif joint." };
  if (p.salarieUserId !== s.userId && !(await responsablePermissions(s, id))) return { ok: false, message: "Ce justificatif ne vous est pas destiné." };
  const url = await urlSignee(p.justificatif);
  return url ? { ok: true, url } : { ok: false, message: "Le dépôt de fichiers ne répond pas." };
}

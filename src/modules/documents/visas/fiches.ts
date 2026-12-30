import "server-only";

import type { Droit } from "@/lib/droits/catalogue";
import { fmt } from "@/lib/format";
import type { RapportVu } from "@/modules/activite-commerciale/requetes";
import { finSemaine } from "@/modules/activite-commerciale/regles";
import { LIBELLE_SENS } from "@/modules/magasin/regles";
import type { BonVu } from "@/modules/magasin/requetes";
import { LIBELLE_NATURE } from "@/modules/technicien/regles";
import type { ControleVu, HebdoVu, PlanVu } from "@/modules/technicien/requetes";
import type { DossierVue } from "@/modules/discipline/requetes";
import type { DossierMensuel } from "@/modules/comptabilite/dossier";
import type { AttestationTravail } from "@/modules/personnes/attestations-donnees";
import type { ContratTravail } from "@/modules/personnes/contrats-donnees";
import type { NoteVue } from "@/modules/presences/notes";
import type { CongeAImprimer, PermissionAImprimer } from "@/modules/presences/requetes";
import type { OrdreComplet } from "@/modules/ordres-mission/ordres";
import { estValide } from "@/modules/ordres-mission/regles";
import type { PageJournal } from "@/modules/projets/journal";
import type { VisiteVue } from "@/modules/projets/visites";
import type { EvaluationComplete } from "@/modules/taches/evaluations";
import type { RapportComplet } from "@/modules/taches/rapports";
import type { LigneTransmission } from "@/modules/transmissions/requetes";
import type { CommandeInterneVue } from "@/modules/tresorerie/requetes-commandes-internes";
import type { AvanceVue, BonVue, CompteVue } from "@/modules/tresorerie/requetes";
import type { OrdreVirement, ReleveCompte } from "@/modules/tresorerie/requetes-mouvements";

import type { FicheAViser } from "./donnees";
import { comptable, pdg, type Titulaires } from "./postes";
import { casesDe } from "./regles";
import { symboleDevise } from "@/lib/reglages";

/**
 * Une fiche de l'application, décrite pour être signée : son nom au registre,
 * ce que la signature couvre (`faits`), et qui signe quelle case.
 *
 * `faits` ne contient que le FOND. Y laisser un statut ou une date de
 * décaissement ferait tomber les signatures à chaque étape du circuit.
 *
 * Une nouvelle fiche avec une case de signature : son type dans
 * `TYPES_FICHE`, ses cases dans `CIRCUITS_DEPART`, sa fonction ici, puis
 * `visasDeFiche` dans sa page et `GrilleVisas` dans son document.
 */

const jour = (d: string) => d.split("-").reverse().join("/");
const periode = (du: string, au: string) => (du === au ? `le ${jour(du)}` : `du ${jour(du)} au ${jour(au)}`);

const CAISSIER: Droit[] = ["tresorerie.caisse.tenir"];
const DIRECTION: Droit[] = ["budgets.direction.valider"];

/** « e:<fiche> » ou « u:<compte> », tels que les bons les portent. */
function compteDuBeneficiaire(t: Titulaires, ref: string | null): (string | null | undefined)[] {
  if (ref?.startsWith("e:")) return [...(t.collaborateur(ref.slice(2)).comptes ?? [])];
  return ref?.startsWith("u:") ? [ref.slice(2)] : [];
}

export function ficheBonCaisse(t: Titulaires, b: BonVue): FicheAViser {
  const visa = b.approuveLe ?? b.demandeLe;
  return {
    type: "bon_caisse",
    cle: b.id,
    numero: b.numero,
    titre: `${b.beneficiaire}, ${fmt(b.montant)} ${symboleDevise()} — ${b.motif}`,
    lien: `/tresorerie/caisse/bons/${b.id}`,
    faits: [b.numero, b.montant, b.nature, b.beneficiaire, b.motif],
    fermee: b.statut !== "approuve" && b.statut !== "decaisse",
    cases: casesDe("bon_caisse", {
      comptable: { ...comptable(t), date: visa },
      pdg: { ...pdg(t), date: visa },
      beneficiaire: { nom: b.beneficiaire, comptes: compteDuBeneficiaire(t, b.beneficiaireRef), surPlace: CAISSIER, date: b.decaisseLe ?? b.demandeLe },
    }),
  };
}

export function ficheCommandeInterne(t: Titulaires, c: CommandeInterneVue): FicheAViser {
  const visa = c.approuveLe ?? c.demandeLe;
  return {
    type: "commande_interne",
    cle: c.id,
    numero: c.numero,
    titre: `${c.objet}, ${fmt(c.total)} ${symboleDevise()}`,
    lien: `/tresorerie/caisse/commandes/${c.id}`,
    faits: [c.numero, c.objet, c.beneficiaire, c.lignes, c.remise, c.total],
    fermee: c.statut !== "approuve",
    cases: casesDe("commande_interne", {
      beneficiaire: { nom: c.beneficiaire, comptes: compteDuBeneficiaire(t, c.beneficiaireRef), surPlace: CAISSIER, date: c.demandeLe },
      comptable: { ...comptable(t), date: visa },
      pdg: { ...pdg(t), date: visa },
    }),
  };
}

export function ficheAvance(t: Titulaires, a: AvanceVue): FicheAViser {
  return {
    type: "avance",
    cle: a.id,
    numero: a.numero,
    titre: `${a.beneficiaire}, ${fmt(a.montant)} ${symboleDevise()} — ${a.motif}`,
    lien: `/tresorerie/caisse/avances/${a.id}`,
    faits: [a.numero, a.montant, a.beneficiaire, a.motif, a.echeance],
    fermee: a.annuleLe !== null,
    cases: casesDe("avance", {
      comptable: { ...comptable(t), date: a.remiseLe },
      pdg: { ...pdg(t), date: a.remiseLe },
      beneficiaire: { nom: a.beneficiaire, comptes: t.collaborateur(a.beneficiaireEmployeId).comptes, surPlace: CAISSIER, date: a.remiseLe },
    }),
  };
}

export function ficheTableauCaisse(t: Titulaires, caisse: CompteVue, du: string, au: string, r: ReleveCompte): FicheAViser {
  return {
    type: "tableau_caisse",
    cle: `${caisse.id}_${du}_${au}`,
    numero: caisse.nom,
    titre: `${caisse.nom} ${periode(du, au)}, solde ${fmt(r.cloture)} ${symboleDevise()}`,
    lien: `/tresorerie/caisse/tableau?compte=${caisse.id}&du=${du}&au=${au}`,
    faits: r,
    cases: casesDe("tableau_caisse", {
      caissier: { nom: caisse.responsable, comptes: [caisse.responsableUserId], droits: CAISSIER },
      comptable: comptable(t),
      pdg: pdg(t),
    }),
  };
}

export function ficheOrdreVirement(t: Titulaires, id: string, o: OrdreVirement): FicheAViser {
  return {
    type: "ordre_virement",
    cle: id,
    numero: o.numero,
    titre: `${o.beneficiaire?.nom ?? "Virement"}, ${fmt(o.montant)} ${symboleDevise()} — ${o.libelle}`,
    lien: `/imprimer/ordre-virement/${id}`,
    faits: [o.numero, o.date, o.montant, o.libelle, o.ribBeneficiaire, o.beneficiaire?.nom, o.compte.reference],
    fermee: o.statut === "annule",
    cases: casesDe("ordre_virement", { pdg: pdg(t) }),
  };
}

export function ficheCommandeAchat(
  t: Titulaires,
  c: { id: string; numero: string; statut: string; fournisseurNom: string; dateCommande: string; totalHt: number; totalTva: number; totalTtc: number },
  lignes: readonly { designation: string; quantite: number; prixUnitaireHt: number; tauxTva: number }[],
): FicheAViser {
  return {
    type: "commande_achat",
    cle: c.id,
    numero: c.numero,
    titre: `${c.fournisseurNom}, ${fmt(c.totalTtc)} ${symboleDevise()}`,
    lien: `/imprimer/commande/${c.id}`,
    faits: [c.numero, c.dateCommande, c.fournisseurNom, c.totalHt, c.totalTva, c.totalTtc, lignes.map((l) => [l.designation, l.quantite, l.prixUnitaireHt, l.tauxTva])],
    fermee: c.statut === "brouillon" || c.statut === "annulee",
    cases: casesDe("commande_achat", { comptable: comptable(t), pdg: pdg(t) }),
  };
}

const abandonnee = (statut: string) => statut === "refuse" || statut === "annule";

export function ficheConge(t: Titulaires, c: CongeAImprimer): FicheAViser {
  return {
    type: "conge",
    cle: c.id,
    numero: c.numero,
    titre: `${c.nom}, ${c.libelleNature.toLocaleLowerCase("fr")} ${periode(c.debut, c.fin)}`,
    lien: `/imprimer/demande-conge/${c.id}`,
    faits: [c.numero, c.nom, c.nature, c.debut, c.fin, c.debutDemi, c.finDemi, c.jours, c.motif],
    fermee: abandonnee(c.statut),
    cases: casesDe("conge", {
      demandeur: { nom: c.nom, comptes: [c.salarieUserId], surPlace: ["conges.valider"] },
      responsable: { ...t.superieurDe(c), droits: ["conges.valider"] },
      direction: { droits: ["conges.administrer"] },
    }),
  };
}

export function fichePermission(t: Titulaires, p: PermissionAImprimer): FicheAViser {
  return {
    type: "permission",
    cle: p.id,
    numero: p.numero,
    titre: `${p.nom}, ${p.libelleMotif.toLocaleLowerCase("fr")} ${periode(p.debut, p.fin)}`,
    lien: `/imprimer/demande-permission/${p.id}`,
    faits: [p.numero, p.nom, p.genre, p.debut, p.fin, p.heureDebut, p.heureFin, p.motif, p.precision],
    fermee: abandonnee(p.statut),
    cases: casesDe("permission", {
      demandeur: { nom: p.nom, comptes: [p.salarieUserId], surPlace: ["conges.valider"] },
      responsable: { ...t.superieurDe(p), droits: ["conges.valider"] },
      direction: { droits: ["conges.permission.administrer"] },
    }),
  };
}

export function ficheOrdreMission(t: Titulaires, { ordre: o, missionnaires }: OrdreComplet): FicheAViser {
  const [chef] = missionnaires;
  const assistant = t.du("Assistant(e)");
  return {
    type: "ordre_mission",
    cle: o.id,
    numero: o.numero ?? "Brouillon",
    titre: `${chef.nom}${missionnaires.length > 1 ? ` et ${missionnaires.length - 1} autre${missionnaires.length > 2 ? "s" : ""}` : ""}, ${o.destination} ${periode(o.depart, o.retour)}`,
    lien: `/imprimer/ordre-mission/${o.id}`,
    faits: [o.numero, o.objet, o.destination, o.depart, o.retour, o.transport, o.transportPrecision, o.hebergement, o.instructions, missionnaires.map((m) => [m.employeeId, m.nom]), o.montantJournalier, o.frais, o.total],
    fermee: !estValide(o.statut),
    cases: casesDe("ordre_mission", {
      missionnaire: { nom: chef.nom, comptes: [chef.userId], surPlace: ["missions.ordre.reviser"], date: o.valideLe },
      assistant: { ...(assistant.nom ? assistant : t.du("Assistant(e) de direction")), droits: ["missions.ordre.reviser"], date: o.reviseLe },
      pdg: { ...pdg(t), date: o.valideLe },
    }),
  };
}

export function ficheContrat(t: Titulaires, c: ContratTravail): FicheAViser {
  const stage = c.modele === "stage";
  return {
    type: "contrat_travail",
    cle: c.id,
    numero: c.numero,
    titre: `${c.nom}, ${c.poste}`,
    lien: `/imprimer/contrat-travail/${c.id}`,
    faits: [c.numero, c.modele, c.donnees, c.articles, c.genereLe],
    fermee: c.annuleLe !== null,
    cases: casesDe("contrat_travail", {
      salarie: { nom: c.donnees.nom, comptes: t.collaborateur(c.employeeId).comptes, surPlace: ["personnes.dossier.gerer"] },
      employeur: { ...t.nomme(c.donnees.signataireNom), droits: DIRECTION },
    }).map((x) => (stage && x.place === "salarie" ? { ...x, qualite: "Le Stagiaire" } : x)),
  };
}

export function ficheAttestation(t: Titulaires, a: AttestationTravail): FicheAViser {
  return {
    type: "attestation_travail",
    cle: a.id,
    numero: a.numero,
    titre: a.nom,
    lien: `/imprimer/attestation-travail/${a.id}`,
    // Tout y est figé à la délivrance ; seule l'annulation change ensuite.
    faits: [a.numero, a.nom, a.poste, a.delivreeLe, a.signataireNom, a.signataireQualite],
    fermee: a.annuleLe !== null,
    cases: casesDe("attestation_travail", { employeur: { ...t.nomme(a.signataireNom), droits: DIRECTION } }),
  };
}

/** Une note de service se signe une fois publiée : son texte ne bouge plus. */
export function ficheNoteService(t: Titulaires, n: NoteVue): FicheAViser {
  return {
    type: "note_service",
    cle: n.id,
    numero: n.numero ?? "Note de service",
    titre: n.objet,
    lien: `/imprimer/note-service/${n.id}`,
    faits: [n.numero, n.du, n.au, n.objet, n.corps],
    fermee: n.statut !== "publiee",
    cases: casesDe("note_service", { pdg: { ...pdg(t), date: n.publieeLe } }),
  };
}

export function ficheBulletin(t: Titulaires, b: { id: string; numero: string; nom: string; employeId: string; net: number; annuleLe: Date | null }, mois: string): FicheAViser {
  return {
    type: "bulletin_paie",
    cle: b.id,
    numero: b.numero,
    titre: `${b.nom}, paie de ${mois}`,
    lien: `/paie/bulletins/${b.id}`,
    // Un bulletin numéroté ne se réécrit pas : corrigé, il est annulé et réédité sous un autre numéro.
    faits: [b.numero, b.nom, b.net],
    fermee: b.annuleLe !== null,
    cases: casesDe("bulletin_paie", {
      employeur: { ...t.du("PDG"), droits: [...DIRECTION, "personnes.paie.valider"] },
      salarie: { nom: b.nom, comptes: t.collaborateur(b.employeId).comptes, surPlace: ["personnes.paie.payer"] },
    }),
  };
}

export function ficheRapportJournalier(t: Titulaires, r: RapportComplet): FicheAViser {
  return {
    type: "rapport_journalier",
    cle: r.id,
    numero: r.numero ?? "",
    titre: `${r.fiche.nom}, ${jour(r.jour)}`,
    lien: `/imprimer/rapport-journalier/${r.id}`,
    faits: [r.numero, r.jour, r.lignes, r.difficultes, r.prevuDemain],
    fermee: !r.numero || r.statut === "brouillon",
    cases: casesDe("rapport_journalier", {
      collaborateur: { nom: r.fiche.nom, comptes: [r.userId] },
      responsable: { nom: r.fiche.superieurNom, comptes: [r.fiche.superieurUserId], droits: ["taches.rapport.suivre"] },
      pdg: pdg(t),
    }),
  };
}

export function ficheRapportTaches(t: Titulaires, genre: "jour" | "semaine", du: string, au: string, faits: unknown): FicheAViser {
  return {
    type: "rapport_taches",
    cle: `${du}_${au}`,
    numero: genre === "jour" ? "Récapitulatif du jour" : "Récapitulatif de la semaine",
    titre: periode(du, au),
    lien: `/imprimer/rapport-taches?periode=${genre}&jour=${du}`,
    faits,
    cases: casesDe("rapport_taches", {
      auteur: { droits: ["taches.rapport.suivre"] },
      gerant: { ...t.du("Gérant"), droits: ["taches.evaluer"] },
      pdg: pdg(t),
    }),
  };
}

export function ficheEvaluation(t: Titulaires, { evaluation: e, nom }: EvaluationComplete): FicheAViser {
  return {
    type: "evaluation",
    cle: e.id,
    numero: e.numero,
    titre: `${nom} ${periode(e.periodeDebut, e.periodeFin)}`,
    lien: `/imprimer/evaluation/${e.id}`,
    faits: [e.numero, nom, e.periodeDebut, e.periodeFin, e.noteFinale, e.noteAppreciation, e.tauxRealisation, e.commentaire],
    fermee: e.statut !== "publiee",
    cases: casesDe("evaluation", {
      collaborateur: { nom, comptes: [e.userId, ...(t.collaborateur(e.employeeId).comptes ?? [])], surPlace: ["taches.evaluer"] },
      responsable: { ...t.superieurDe({ employeeId: e.employeeId, userId: e.userId }), droits: ["taches.evaluer"] },
      pdg: pdg(t),
    }),
  };
}

export function ficheRapportCommercial(t: Titulaires, r: RapportVu): FicheAViser {
  return {
    type: "rapport_commercial",
    cle: r.id,
    numero: r.numero ?? "",
    titre: `${r.commercial}, semaine ${periode(r.semaine, finSemaine(r.semaine))}`,
    lien: `/imprimer/rapport-commercial/${r.id}`,
    faits: [r.numero, r.commercial, r.semaine, r.chiffres, r.objectifs, r.faitsMarquants, r.difficultes, r.semaineProchaine],
    fermee: r.statut === "brouillon",
    cases: casesDe("rapport_commercial", {
      commercial: { nom: r.commercial, comptes: [r.commercialUserId] },
      gerant: { ...t.du("Gérant"), droits: ["commercial.prospection.superviser"] },
    }),
  };
}

export function ficheRapportVisite(t: Titulaires, r: VisiteVue): FicheAViser {
  return {
    type: "rapport_visite",
    cle: r.id,
    numero: r.numero ?? "",
    titre: `${r.site}, ${jour(r.jour)}`,
    lien: `/imprimer/rapport-visite/${r.id}`,
    // La réception d'une pièce n'est pas le fond du rapport : `donnees` n'en porte que les noms.
    faits: r.donnees,
    fermee: r.statut === "brouillon" || r.statut === "a_corriger",
    cases: casesDe("rapport_visite", {
      redacteur: { nom: r.redacteur, comptes: [r.redigeParUserId], date: r.transmisLe },
      responsable_projets: { ...t.du("Responsable projet"), droits: ["projet.gerer"], date: r.statut === "valide" ? r.reluLe : null },
    }),
  };
}

interface Chantier {
  id: string;
  code: string;
  nom: string;
}

/** Les cases communes aux fiches du technicien. `examine` : la session conduit ce chantier. */
const casesTechnicien = (type: "plan_travail" | "hebdo_chantier" | "controle_chantier", redacteur: { nom: string | null; userId: string | null }, responsable: string | null, sessionUserId: string, examine: boolean) =>
  casesDe(type, {
    technicien: { nom: redacteur.nom, comptes: [redacteur.userId] },
    responsable_travaux: { nom: responsable, comptes: examine ? [sessionUserId] : [] },
    client: { recueillir: examine },
  });

export function fichePlanTravail(projet: Chantier, p: PlanVu, sessionUserId: string, examine: boolean): FicheAViser {
  return {
    type: "plan_travail",
    cle: p.id,
    numero: p.numero,
    titre: projet.nom,
    lien: `/imprimer/plan-travail/${projet.id}`,
    // Les étapes se cochent tout au long du chantier : elles ne font pas tomber les signatures.
    faits: [p.numero, projet.code, p.debut, p.objectifs, p.contraintes, p.avis, p.materiel],
    fermee: p.pretLe === null,
    cases: casesTechnicien("plan_travail", { nom: null, userId: p.creePar }, p.pretPar, sessionUserId, examine),
  };
}

export function ficheHebdo(projet: Chantier, r: HebdoVu, sessionUserId: string, examine: boolean): FicheAViser {
  return {
    type: "hebdo_chantier",
    cle: r.id,
    numero: r.numero ?? "",
    titre: `${projet.nom}, semaine ${periode(r.semaine, finSemaine(r.semaine))}`,
    lien: `/imprimer/hebdo-chantier/${projet.id}?semaine=${r.semaine}`,
    faits: [r.numero, projet.code, r.semaine, r.chiffres, r.bilan, r.difficultes, r.besoins, r.semaineProchaine],
    fermee: r.statut === "brouillon",
    cases: casesTechnicien("hebdo_chantier", { nom: r.redacteur, userId: r.redigeParUserId }, r.vuPar, sessionUserId, examine),
  };
}

export function ficheControle(projet: Chantier, c: ControleVu, sessionUserId: string, examine: boolean): FicheAViser {
  return {
    type: "controle_chantier",
    cle: c.id,
    numero: c.numero,
    titre: `${LIBELLE_NATURE[c.nature]}, ${c.ouvrage} (${projet.nom})`,
    lien: `/imprimer/controle-chantier/${projet.id}?controle=${c.id}`,
    faits: [c.numero, projet.code, c.nature, c.jour, c.ouvrage, c.points, c.observations, c.presents],
    cases: casesTechnicien("controle_chantier", { nom: c.controleur, userId: c.controleParUserId }, null, sessionUserId, examine),
  };
}

/** Un bon d'entrée ou de sortie. `tient` : la session est au magasin, elle fait signer la personne présente. */
export function ficheBonMagasin(site: string, b: BonVu, sessionUserId: string, qui: { tient: boolean; conduit: boolean }): FicheAViser {
  return {
    type: "bon_magasin",
    cle: b.id,
    numero: b.numero,
    titre: `${LIBELLE_SENS[b.sens]}, ${site}`,
    lien: `/imprimer/bon-magasin/${b.id}`,
    // Les quantités du bon, pas celles de l'acceptation : la remise se signe avant.
    faits: [b.numero, b.sens, b.nature, site, b.jour, b.tiersNom, b.reference, b.motif, b.retourPrevu, b.lignes.map((l) => [l.articleId, l.quantite, l.etat])],
    fermee: b.statut === "refuse" || b.statut === "annule",
    cases: casesDe("bon_magasin", {
      magasinier: { nom: b.etabliPar, comptes: [b.etabliParUserId] },
      remise: { nom: b.tiersNom, recueillir: qui.tient || qui.conduit },
      responsable_travaux: { nom: b.statut === "accepte" ? b.decidePar : null, comptes: qui.conduit && b.etabliParUserId !== sessionUserId ? [sessionUserId] : [] },
    }),
  };
}

/** Les deux fiches de chantier. `examine` : la session valide ce chantier, elle signe donc pour qui le conduit. */
export function ficheChantier(modele: "suivi" | "journal", projet: { id: string; code: string; nom: string }, page: PageJournal, sessionUserId: string, examine: boolean): FicheAViser {
  const redacteur = { nom: page.redacteur, comptes: [page.redigeParUserId], recueillir: examine };
  const conducteur = { nom: page.valideur, comptes: examine ? [sessionUserId] : [] };
  // Le cumul ne se fige qu'à la validation : le signer ferait tomber la signature du chef de chantier.
  const sansCumuls = page.fiche && { ...page.fiche, travaux: page.fiche.travaux.map((l) => ({ ...l, cumul: undefined })) };
  const type = modele === "suivi" ? "suivi_chantier" : "journal_chantier";
  return {
    type,
    cle: page.id,
    numero: projet.code,
    titre: `${projet.nom}, ${jour(page.jour)}`,
    lien: `/imprimer/${modele}-chantier/${projet.id}?jour=${page.jour}`,
    faits: [page.jour, page.meteo, page.arretIntemperies, page.effectifOuvriers, page.effectifEncadrement, page.effectifSousTraitants, page.travauxRealises, page.avancement, page.epiConformes, page.securite, page.materiels, page.incidents, page.decisions, page.observations, sansCumuls],
    fermee: page.statut === "brouillon",
    cases: casesDe(type, { chef_chantier: redacteur, entreprise: redacteur, responsable_travaux: conducteur, maitre_oeuvre: conducteur, bailleur: { recueillir: examine } }),
  };
}

export function ficheDossierMensuel(t: Titulaires, d: DossierMensuel): FicheAViser {
  return {
    type: "dossier_mensuel",
    cle: d.mois,
    numero: `Dossier ${d.mois.split("-").reverse().join("/")}`,
    titre: "Dossier mensuel de la direction",
    lien: `/imprimer/dossier-mensuel/${d.mois}`,
    faits: [d.mois, d.note, d.contenu],
    // Tant qu'il n'est pas transmis, ses états bougent à chaque écriture.
    fermee: d.transmisLe === null,
    cases: casesDe("dossier_mensuel", { comptable: comptable(t), pdg: pdg(t) }),
  };
}

export function ficheBordereau(b: LigneTransmission, destinataire: string | null, emetteur: string | null): FicheAViser {
  const surPlace: Droit[] = ["transmissions.emettre"];
  return {
    type: "bordereau",
    cle: b.id,
    numero: b.numero,
    titre: b.objet,
    lien: `/imprimer/bordereau/${b.id}`,
    faits: [b.numero, b.sens, b.objet, b.mention, b.pieces],
    cases: casesDe("bordereau", {
      // Le porteur ou le représentant de l'entreprise n'est pas connu d'avance : son nom se saisit.
      remis: b.sens === "entrante" ? { surPlace } : { nom: emetteur, comptes: [b.emetteurUserId] },
      recu: b.sens === "sortante" ? { surPlace } : { nom: b.sens === "interne" ? destinataire : null, comptes: [b.sens === "interne" ? b.destinataireUserId : b.responsableUserId] },
    }),
  };
}

export function ficheCourrier(t: Titulaires, c: { id: string; numero: string; objet: string; corps: string; destinataire: string | null; dateCourrier: string; signataire: string; fonction: string | null; confidentiel?: boolean }): FicheAViser {
  return {
    type: "courrier",
    cle: c.id,
    numero: c.numero,
    // Le titre paraît au registre et dans les rappels, hors des destinataires.
    titre: c.confidentiel ? "Courrier confidentiel" : c.objet,
    lien: `/imprimer/courrier/${c.id}`,
    faits: [c.numero, c.objet, c.corps, c.destinataire, c.dateCourrier, c.signataire, c.fonction],
    cases: casesDe("courrier", { signataire: { ...t.nomme(c.signataire), droits: DIRECTION } }),
  };
}

/**
 * Les trois lettres d'un dossier disciplinaire. Titre neutre : il paraît au
 * registre et dans la cloche, hors de ceux qui suivent le dossier.
 */
export function ficheDiscipline(t: Titulaires, d: DossierVue, piece: "rapport" | "demande" | "sanction", qui: { decideurs: readonly string[]; conduit: boolean }): FicheAViser {
  const commun = { cle: d.id, numero: d.numero, titre: "Dossier confidentiel", lien: `/imprimer/discipline/${d.id}?piece=${piece}` };
  // Par délégation, celui qui a décidé signe en son nom ; sinon c'est la direction.
  const direction = (delegue: boolean, nom: string | null, compte: string | null) => {
    if (delegue) return { nom, comptes: [compte] };
    // Personne ne signe pour l'ordre de qui décide. Mise en cause, la direction ne signe pas aussi pour elle-même.
    return { nom: pdg(t).nom, comptes: qui.decideurs.filter((u) => u !== d.salarieUserId) };
  };
  const salarie = { nom: d.nom, comptes: [d.salarieUserId], recueillir: qui.conduit };
  if (piece === "rapport") {
    return {
      ...commun,
      type: "rapport_faits",
      faits: [d.numero, d.employeeId, d.categorie, d.faitsLe, d.connuLe, d.lieu, d.faits, d.temoins, d.sanctionProposee],
      cases: casesDe("rapport_faits", { auteur: { nom: d.signaleParNom, comptes: [d.signaleParUserId] } }),
    };
  }
  if (piece === "demande") {
    return {
      ...commun,
      type: "demande_explications",
      faits: [d.numero, d.employeeId, d.categorie, d.faitsLe, d.lieu, d.faits, d.delaiHeures],
      cases: casesDe("demande_explications", { direction: direction(d.demandeDeleguee, d.demandeParNom, d.demandeParUserId), salarie }),
    };
  }
  return {
    ...commun,
    type: "notification_sanction",
    faits: [d.numero, d.employeeId, d.sanction, d.fauteLourde, d.motifs, d.miseAPiedDebut, d.miseAPiedFin],
    fermee: d.statut === "annule",
    cases: casesDe("notification_sanction", { direction: direction(d.decisionDeleguee, d.decideParNom, d.decideParUserId), salarie }),
  };
}

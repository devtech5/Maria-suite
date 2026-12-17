import { describe, expect, it } from "vitest";

import { chiffrer, creerCoffre, dechiffrer, ouvrirCoffre, reenvelopper } from "@/lib/hors-ligne/chiffrement";
import {
  conflitJournal,
  deverrouillageExige,
  DUREE_MAX_HORS_LIGNE_MS,
  heureDans,
  heuresRestantes,
  horsLigneEchu,
  INACTIVITE_DEVERROUILLAGE_MS,
  jourDans,
  libelleEtat,
  lireMutation,
} from "@/lib/hors-ligne/regles";

const ID = "0193f0a0-0000-7000-8000-000000000001";
const PROJET = "0193f0a0-0000-7000-8000-000000000002";
const W = "0193f0a0-0000-7000-8000-000000000003";

const journal = (donnees: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  id: ID,
  type: "journal.enregistrer",
  rang: 1,
  creeLe: "2026-12-17T10:00:00.000Z",
  baseVersion: null,
  donnees: {
    projetId: PROJET,
    jour: "2026-12-17",
    meteo: "pluie",
    arretIntemperies: true,
    effectifOuvriers: "12",
    effectifEncadrement: "2",
    effectifSousTraitants: "",
    travauxRealises: "Coulage dalle R+1",
    avancement: "40",
    epiConformes: "oui",
    securite: "",
    incidents: "",
    decisions: "",
    observations: "",
    materiels: [{ sens: "livre", designation: "Ciment", quantite: "20", unite: "sac", reference: "" }],
    soumettre: true,
    ...donnees,
  },
  ...extra,
});

describe("lecture d'une saisie reçue d'un appareil", () => {
  it("relit une page de journal bien formée", () => {
    const m = lireMutation(journal());
    expect(m?.type).toBe("journal.enregistrer");
    expect(m?.baseVersion).toBeNull();
    if (m?.type === "journal.enregistrer") {
      expect(m.donnees.soumettre).toBe(true);
      expect(m.donnees.forcer).toBe(false);
      expect(m.donnees.materiels).toHaveLength(1);
    }
  });

  it("refuse un identifiant qui n'est pas un UUID, un type inconnu ou un jour illisible", () => {
    expect(lireMutation(journal({}, { id: "1" }))).toBeNull();
    expect(lireMutation(journal({}, { type: "paie.valider" }))).toBeNull();
    expect(lireMutation(journal({ jour: "17/12/2026" }))).toBeNull();
    expect(lireMutation(journal({ projetId: "x" }))).toBeNull();
    expect(lireMutation(null)).toBeNull();
    expect(lireMutation("texte")).toBeNull();
  });

  it("refuse un texte trop long ou trop de lignes de matériel", () => {
    expect(lireMutation(journal({ travauxRealises: "x".repeat(4001) }))).toBeNull();
    expect(lireMutation(journal({ materiels: Array.from({ length: 41 }, () => ({ sens: "livre", designation: "a", quantite: "1", unite: "u", reference: "" })) }))).toBeNull();
  });

  it("refuse une version de base qui n'est pas un entier", () => {
    expect(lireMutation(journal({}, { baseVersion: 1.5 }))).toBeNull();
    expect(lireMutation(journal({}, { baseVersion: 3 }))?.baseVersion).toBe(3);
  });

  it("relit une arrivée, un départ, un bon et un geste de tâche", () => {
    const base = { id: ID, rang: 2, creeLe: "2026-12-17T10:00:00Z" };
    expect(lireMutation({ ...base, type: "presence.arrivee", donnees: { projetId: PROJET, jour: "2026-12-17", presenceId: ID, workerId: W, heure: "07:30" } })?.type).toBe("presence.arrivee");
    expect(lireMutation({ ...base, type: "presence.arrivee", donnees: { projetId: PROJET, jour: "2026-12-17", presenceId: ID, workerId: W, heure: "25:00" } })).toBeNull();
    expect(lireMutation({ ...base, type: "presence.depart", donnees: { projetId: PROJET, presenceId: ID, heure: "17:00", fraction: 1000 } })?.type).toBe("presence.depart");
    expect(lireMutation({ ...base, type: "presence.depart", donnees: { projetId: PROJET, presenceId: ID, heure: "17:00", fraction: 0.5 } })).toBeNull();
    expect(lireMutation({ ...base, type: "bon.demander", donnees: { bonId: ID, caisseId: W, nature: "carburant", montant: "15000", beneficiaire: "Kouassi Yao", motif: "Gasoil groupe" } })?.type).toBe("bon.demander");
    expect(lireMutation({ ...base, type: "tache.geste", donnees: { tacheId: ID, geste: "terminer" } })?.type).toBe("tache.geste");
    // Les gestes qui ne se font pas hors ligne sont refusés dès la lecture.
    expect(lireMutation({ ...base, type: "tache.geste", donnees: { tacheId: ID, geste: "annuler" } })).toBeNull();
  });

  it("refuse un rang négatif ou une date illisible", () => {
    expect(lireMutation(journal({}, { rang: -1 }))).toBeNull();
    expect(lireMutation(journal({}, { creeLe: "hier" }))).toBeNull();
  });
});

describe("conflit sur une page de journal", () => {
  it("aucun conflit sur une page que personne n'a encore ouverte", () => {
    expect(conflitJournal(null, null, false)).toBe(false);
    expect(conflitJournal(2, null, false)).toBe(false);
  });
  it("aucun conflit quand l'appareil détenait la version courante", () => {
    expect(conflitJournal(3, 3, false)).toBe(false);
  });
  it("conflit quand la page a bougé, ou qu'elle est née en ligne entre-temps", () => {
    expect(conflitJournal(3, 4, false)).toBe(true);
    expect(conflitJournal(null, 1, false)).toBe(true);
  });
  it("le choix explicite de la personne lève le conflit", () => {
    expect(conflitJournal(3, 4, true)).toBe(false);
  });
});

describe("délais du hors ligne", () => {
  const t0 = Date.UTC(2026, 11, 17, 8);
  it("72 heures au plus sans le serveur", () => {
    expect(horsLigneEchu(t0, t0 + DUREE_MAX_HORS_LIGNE_MS)).toBe(false);
    expect(horsLigneEchu(t0, t0 + DUREE_MAX_HORS_LIGNE_MS + 1)).toBe(true);
    expect(horsLigneEchu(null, t0)).toBe(true);
    expect(heuresRestantes(t0, t0)).toBe(72);
    expect(heuresRestantes(t0, t0 + 1000)).toBe(72);
    expect(heuresRestantes(t0, t0 + 3600_000 + 1)).toBe(71);
    expect(heuresRestantes(t0, t0 + 100 * 3600_000)).toBe(0);
  });
  it("mot de passe redemandé après 30 minutes sans activité", () => {
    expect(deverrouillageExige(t0, t0 + INACTIVITE_DEVERROUILLAGE_MS)).toBe(false);
    expect(deverrouillageExige(t0, t0 + INACTIVITE_DEVERROUILLAGE_MS + 1)).toBe(true);
    expect(deverrouillageExige(null, t0)).toBe(true);
  });
  it("jour et heure dans le fuseau de l'entreprise", () => {
    const minuitPasse = new Date(Date.UTC(2026, 11, 17, 23, 30));
    expect(jourDans("Africa/Abidjan", minuitPasse)).toBe("2026-12-17");
    expect(jourDans("Europe/Paris", minuitPasse)).toBe("2026-12-18");
    expect(heureDans("Africa/Abidjan", minuitPasse)).toBe("23:30");
  });
  it("libellé du bandeau", () => {
    expect(libelleEtat(true, 0, 0)).toBe("En ligne");
    expect(libelleEtat(false, 3, 1)).toBe("Hors ligne · 3 saisies à envoyer · 1 à revoir");
    expect(libelleEtat(false, 1, 2)).toBe("Hors ligne · 1 saisie à envoyer · 2 à revoir");
  });
});

describe("chiffrement des données de l'appareil", () => {
  it("le bon mot de passe ouvre le coffre, un mauvais non", async () => {
    const { coffre, cle } = await creerCoffre("Maria-2026!");
    const chiffre = await chiffrer(cle, { chantier: "CH-001", montant: 15000 });
    const rouverte = await ouvrirCoffre(coffre, "Maria-2026!");
    expect(rouverte).not.toBeNull();
    expect(await dechiffrer(rouverte!, chiffre)).toEqual({ chantier: "CH-001", montant: 15000 });
    expect(await ouvrirCoffre(coffre, "maria-2026!")).toBeNull();
  });

  it("la clé de données n'est pas exportable", async () => {
    const { cle } = await creerCoffre("Maria-2026!");
    expect(cle.extractable).toBe(false);
    await expect(globalThis.crypto.subtle.exportKey("raw", cle)).rejects.toThrow();
  });

  it("ce qui est stocké ne contient pas le texte en clair", async () => {
    const { cle } = await creerCoffre("Maria-2026!");
    const c = await chiffrer(cle, { nom: "Kouassi Yao" });
    expect(new TextDecoder().decode(c.donnees)).not.toContain("Kouassi");
  });

  it("deux coffres du même mot de passe ne se lisent pas l'un l'autre", async () => {
    const a = await creerCoffre("Maria-2026!");
    const b = await creerCoffre("Maria-2026!");
    const c = await chiffrer(a.cle, "secret");
    await expect(dechiffrer(b.cle, c)).rejects.toThrow();
  });

  it("un changement de mot de passe garde les données lisibles", async () => {
    const { coffre, cle } = await creerCoffre("Ancien-2026!");
    const c = await chiffrer(cle, { file: 3 });
    expect(await reenvelopper(coffre, "Faux-2026!", "Nouveau-2026!")).toBeNull();
    const nouveau = (await reenvelopper(coffre, "Ancien-2026!", "Nouveau-2026!"))!;
    expect(await ouvrirCoffre(nouveau, "Ancien-2026!")).toBeNull();
    const rouverte = (await ouvrirCoffre(nouveau, "Nouveau-2026!"))!;
    expect(await dechiffrer(rouverte, c)).toEqual({ file: 3 });
  });
});

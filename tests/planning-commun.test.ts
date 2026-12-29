import { describe, expect, it } from "vitest";

import { effetUrgence, lienValide, lireProgramme, occurrences, prochainLibre } from "@/modules/planning/agenda-regles";
import { etatActuel, type Bloc, type Creneau } from "@/modules/planning/calcul";
import { disponibilite, disponibiliteDuJour, echelle, ranger } from "@/modules/planning/commun-regles";
import { periodeEvenement, periodesDepartement, periodesSemaineType, periodesTache, periodeVisite, sansSemaineTypeAbsente, type Lecteur, type TacheSource } from "@/modules/planning/deduites";
import { doubleReservation, gestesDepartement, lireLignesPlanning, refusPeriode, voitPlanning, type ActeurDepartement } from "@/modules/planning/departement-regles";
import { MODELES_SEMAINE } from "@/modules/planning/modeles";

const t = (iso: string) => new Date(`${iso}:00Z`);
const ABIDJAN = "Africa/Abidjan";
const lecteur = (userId: string, ...droits: string[]): Lecteur => ({ userId, droits: new Set(droits) });
const occ = (id: string, debut: string, fin: string) => ({ id, debut: t(debut), fin: t(fin) });

describe("imprévu", () => {
  const urgence = { debut: t("2026-10-06T10:00"), fin: t("2026-10-06T11:00") };
  it("déplace ce qui n'a pas commencé, écourte ce qui est entamé, laisse le reste", () => {
    const e = effetUrgence(urgence, [occ("entame", "2026-10-06T09:00", "2026-10-06T10:30"), occ("prevu", "2026-10-06T10:30", "2026-10-06T11:30"), occ("contigu", "2026-10-06T11:00", "2026-10-06T12:00")], t("2026-10-06T09:55"));
    expect([e.deplaces.map((x) => x.id), e.ecourtes.map((x) => x.id)]).toEqual([["prevu"], ["entame"]]);
  });
  it("replace au premier créneau libre, en heures de bureau, hors week-end et férié", () => {
    const heure = 3_600_000;
    expect(prochainLibre(heure, t("2026-10-06T10:10"), [occ("a", "2026-10-06T11:00", "2026-10-06T12:00")], ABIDJAN)?.debut).toEqual(t("2026-10-06T12:00"));
    // Vendredi 17 h 30 : lundi ; et mardi si lundi est férié.
    expect(prochainLibre(heure, t("2026-10-09T17:30"), [], ABIDJAN)?.debut).toEqual(t("2026-10-12T08:00"));
    expect(prochainLibre(heure, t("2026-10-09T17:30"), [], ABIDJAN, new Set(["2026-10-12"]))?.debut).toEqual(t("2026-10-13T08:00"));
  });
  it("n'accepte qu'un lien https", () => {
    expect([lienValide("https://meet.exemple.ci/a"), lienValide("javascript:alert(1)"), lienValide("http://a.ci"), lienValide("a")]).toEqual([true, false, false, false]);
  });
});

describe("programme de semaine", () => {
  const ligne = (r: Record<string, unknown> = {}) => ({ cle: "a", jour: 1, debut: "08:00", fin: "09:00", titre: "Comité", genre: "reunion", mode: "hybride", lieu: "Salle", livrable: "", ...r });
  it("refuse les lignes qui se chevauchent, deux clés égales, une heure à l'envers", () => {
    expect(lireProgramme([ligne()])).toMatchObject([{ debutMinutes: 480, finMinutes: 540, livrable: null }]);
    expect(() => lireProgramme([ligne(), ligne({ cle: "b", debut: "08:30", fin: "10:00" })])).toThrow(/chevauchent/);
    expect(() => lireProgramme([ligne(), ligne({ jour: 2 })])).toThrow(/Ligne 2/);
    expect(() => lireProgramme([ligne({ fin: "07:00" })])).toThrow(/après le début/);
  });
  it("saute le passé et les jours fériés", () => {
    const o = occurrences(lireProgramme([ligne(), ligne({ cle: "b", jour: 3 })]), "2026-10-05", 2, ABIDJAN, t("2026-10-06T00:00"), new Set(["2026-10-12"]));
    expect(o.map((x) => x.cleProgramme)).toEqual(["b:2026-10-07", "b:2026-10-14"]);
  });
  it("les modèles fournis passent les mêmes contrôles qu'une saisie", () => {
    for (const m of MODELES_SEMAINE) {
      for (const l of m.lignes) expect(l.finMinutes).toBeGreaterThan(l.debutMinutes);
      for (let j = 1; j <= 7; j++) {
        const d = m.lignes.filter((l) => l.jour === j).sort((a, b) => a.debutMinutes - b.debutMinutes);
        expect(d.every((l, i) => i === 0 || l.debutMinutes >= d[i - 1].finMinutes)).toBe(true);
      }
    }
  });
});

describe("planning de département", () => {
  const acteur = (r: Partial<ActeurDepartement> = {}): ActeurDepartement => ({ userId: "u", estProprietaire: false, serviceId: "btp", valide: false, ...r });
  const p = (statut: "brouillon" | "propose" | "valide" | "a_corriger", proposeParUserId: string | null = null) => ({ serviceId: "btp", statut, proposeParUserId });
  it("le département prépare, la direction décide, jamais sur sa propre proposition", () => {
    expect(gestesDepartement(p("brouillon"), acteur())).toEqual({ modifier: true, gestes: ["proposer"] });
    expect(gestesDepartement(p("brouillon"), acteur({ serviceId: "rh" }))).toEqual({ modifier: false, gestes: [] });
    expect(gestesDepartement(p("propose", "u"), acteur({ valide: true })).gestes).toEqual([]);
    expect(gestesDepartement(p("propose", "autre"), acteur({ valide: true })).gestes).toEqual(["valider", "renvoyer"]);
    expect(gestesDepartement(p("propose", "u"), acteur({ estProprietaire: true })).gestes).toEqual(["valider", "renvoyer"]);
    expect(gestesDepartement(p("valide", "autre"), acteur()).gestes).toEqual([]);
  });
  it("un brouillon ne se lit pas d'un autre département", () => {
    expect([voitPlanning(acteur({ serviceId: "rh" }), p("brouillon")), voitPlanning(acteur({ serviceId: "rh" }), p("propose"))]).toEqual([false, true]);
  });
  it("relit les lignes et repère la double réservation", () => {
    const cadre = { debut: "2026-10-05", fin: "2026-10-09", projetIds: ["p1"] };
    const u = "00000000-0000-7000-8000-00000000a0a0";
    const l = (r: Record<string, unknown> = {}) => ({ jour: "2026-10-06", debut: "08:00", fin: "12:00", projetId: "p1", activite: "Coulage", userId: u, surTerrain: true, ...r });
    expect(doubleReservation(lireLignesPlanning([l(), l({ debut: "11:00", fin: "13:00" })], cadre))).toBe(1);
    expect(doubleReservation(lireLignesPlanning([l(), l({ debut: "12:00", fin: "13:00" })], cadre))).toBe(-1);
    expect(() => lireLignesPlanning([l({ jour: "2026-10-12" })], cadre)).toThrow(/période/);
    expect(() => lireLignesPlanning([l({ projetId: "p2" })], cadre)).toThrow(/projets/);
    expect(() => lireLignesPlanning([l({ fin: "" })], cadre)).toThrow(/deux heures/);
    expect(refusPeriode("2027-02-31", "2027-03-01")).not.toBeNull();
  });
  it("validé, chaque ligne désignée devient un créneau", () => {
    const base = { jour: "2026-10-06", projetId: "p1", activite: "Coulage", lieu: "Cocody" };
    const c = periodesDepartement(
      { id: "d", numero: "PLD-2026-00001", projets: new Map([["p1", "Villa"]]), lignes: [{ ...base, debutMinutes: null, finMinutes: null, userId: "u", surTerrain: true }, { ...base, debutMinutes: null, finMinutes: null, userId: "v", surTerrain: false }, { ...base, debutMinutes: 480, finMinutes: 540, userId: null, surTerrain: true }] },
      ABIDJAN,
    );
    expect(c.map((x) => [x.userId, x.statut, x.sansHeure])).toEqual([["u", "sur_terrain", false], ["v", "occupe", true]]);
    expect(c[0].origine?.titre).toBe("Coulage, Villa");
  });
});

describe("alimentation automatique", () => {
  const tache = (r: Partial<TacheSource> = {}): TacheSource => ({ id: "t", numero: "T-1", titre: "Devis", statut: "a_faire", userId: "u", dateDebut: null, echeance: "2026-10-07", heureDebut: null, heureFin: null, demarreeLe: null, termineeLe: null, ...r });
  const maintenant = t("2026-10-06T09:00");
  it("une tâche sans heure ne rend pas indisponible ; avec heures, elle occupe son créneau", () => {
    const sans = periodesTache(tache(), lecteur("x"), maintenant, ABIDJAN);
    expect(sans).toMatchObject([{ sansHeure: true, debut: t("2026-10-07T00:00"), origine: { titre: "Devis", lien: null } }]);
    expect(etatActuel(t("2026-10-07T10:00"), sans, [{ jour: 3, debutMinutes: 480, finMinutes: 1080 }]).statut).toBe("disponible");
    expect(periodesTache(tache({ heureDebut: "09:00", heureFin: "11:00" }), lecteur("u"), maintenant, ABIDJAN)).toMatchObject([{ debut: t("2026-10-07T09:00"), fin: t("2026-10-07T11:00"), origine: { lien: "/taches" } }]);
  });
  it("en retard, elle suit jusqu'à aujourd'hui ; annulée ou sans date, rien", () => {
    expect(periodesTache(tache({ echeance: "2026-10-02" }), lecteur("u"), maintenant, ABIDJAN)[0].fin).toEqual(t("2026-10-07T00:00"));
    expect(periodesTache(tache({ statut: "annulee" }), lecteur("u"), maintenant, ABIDJAN)).toEqual([]);
    expect(periodesTache(tache({ echeance: null }), lecteur("u"), maintenant, ABIDJAN)).toEqual([]);
  });
  it("le nom d'un visiteur et l'objet d'un rendez-vous confidentiel restent masqués", () => {
    const v = { id: "v", numero: "V-1", nom: "M. X", statut: "attendue", userId: "u", attenduLe: t("2026-10-06T10:00"), arriveeLe: null, sortieLe: null };
    expect(periodeVisite(v, lecteur("x"), maintenant)?.origine).toMatchObject({ titre: null, lien: null });
    expect(periodeVisite(v, lecteur("u"), maintenant)?.origine?.titre).toBe("M. X");
    const e = { id: "e", titre: "Banque", genre: "deplacement" as const, mode: "sur_place" as const, debut: maintenant, fin: t("2026-10-06T10:00"), lieu: "Plateau", confidentiel: true, urgent: true, participants: ["awa"] };
    expect(periodeEvenement(e, "pdg", lecteur("x"), "pdg", ABIDJAN)).toMatchObject({ statut: "occupe", lieu: null, urgent: true, origine: { titre: null } });
    for (const l of [lecteur("awa"), lecteur("pdg"), lecteur("x", "planning.direction.gerer")]) expect(periodeEvenement(e, "pdg", l, "pdg", ABIDJAN)).toMatchObject({ statut: "en_deplacement", lieu: "Plateau", origine: { titre: "Banque" } });
  });
});

describe("semaine type", () => {
  const s = { id: "s", userId: "u", nom: "Commercial", debut: "2026-10-06", fin: null, lignes: MODELES_SEMAINE.find((m) => m.cle === "commercial_btp")!.lignes };
  it("se lit depuis son premier jour, hors fériés ; au bureau elle n'occupe pas, en tournée la personne est dehors", () => {
    const c = periodesSemaineType(s, "2026-10-05", "2026-10-11", ABIDJAN, new Set(["2026-10-08"]));
    expect([...new Set(c.map((x) => x.debut.toISOString().slice(0, 10)))]).toEqual(["2026-10-06", "2026-10-07", "2026-10-09"]);
    expect(etatActuel(t("2026-10-06T09:00"), c, []).statut).toBe("sur_terrain");
    expect(etatActuel(t("2026-10-07T15:00"), c, [{ jour: 3, debutMinutes: 480, finMinutes: 1080 }]).statut).toBe("disponible");
  });
  it("un congé l'efface", () => {
    const c = periodesSemaineType(s, "2026-10-06", "2026-10-06", ABIDJAN);
    const conge: Creneau = { id: "c", userId: "u", statut: "en_conge", debut: t("2026-10-06T00:00"), fin: t("2026-10-07T00:00"), lieu: null, note: null };
    expect(sansSemaineTypeAbsente([...c, conge])).toEqual([conge]);
    expect(sansSemaineTypeAbsente([...c, { ...conge, userId: "v" }])).toHaveLength(c.length + 1);
  });
});

describe("disponibilité", () => {
  const plages = [{ jour: 2, debutMinutes: 480, finMinutes: 1080 }];
  const a = t("2026-10-06T09:00");
  const groupe = (etat: ReturnType<typeof etatActuel>, pointage: { depart: string | null } | null, suivi = true) => disponibilite(etat, pointage, suivi).groupe;
  it("se prouve par le pointage quand il est suivi", () => {
    const libre = etatActuel(a, [], plages);
    expect([groupe(libre, null), groupe(libre, { depart: null }), groupe(libre, { depart: "08:30" }), groupe(libre, null, false)]).toEqual(["hors", "disponible", "hors", "disponible"]);
  });
  it("un créneau en cours l'emporte", () => {
    const c = (statut: Creneau["statut"]): Creneau[] => [{ id: "c", userId: "u", statut, debut: t("2026-10-06T08:00"), fin: t("2026-10-06T10:00"), lieu: null, note: null }];
    expect(["en_mission", "en_conge", "en_reunion"].map((x) => groupe(etatActuel(a, c(x as Creneau["statut"]), plages), { depart: null }))).toEqual(["dehors", "absent", "occupe"]);
  });
  it("un autre jour, une absence couvre la mi-journée", () => {
    const b = (statut: Bloc["statut"], debutMinutes: number, finMinutes: number) => ({ statut, debutMinutes, finMinutes, sansHeure: false, habituel: false });
    expect([disponibiliteDuJour([b("en_conge", 0, 1440)], true), disponibiliteDuJour([b("sur_terrain", 480, 600)], true), disponibiliteDuJour([], true), disponibiliteDuJour([], false)]).toEqual(["absent", "dehors", "disponible", "hors"]);
  });
  it("range les chevauchements sur des bandes et élargit l'échelle à ce qui déborde", () => {
    const b = (id: string, debutMinutes: number, finMinutes: number): Bloc => ({ id, statut: "occupe", debutMinutes, finMinutes, lieu: null, note: null }) as Bloc;
    const r = ranger([b("a", 480, 600), b("b", 540, 660), b("c", 600, 700)]);
    expect([r.bandes, r.ranges.map((x) => x.bande)]).toEqual([2, [0, 1, 0]]);
    expect(echelle([b("a", 400, 1200)])).toEqual({ debut: 360, fin: 1200 });
    expect(echelle([b("a", 0, 1440)])).toEqual({ debut: 480, fin: 1080 });
  });
});

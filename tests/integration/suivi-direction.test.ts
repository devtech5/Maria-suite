import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { SaisieSuivi } from "@/modules/planning/suivi";
import { taches } from "@/modules/taches/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let suivi: typeof import("@/modules/planning/suivi");
let agenda: typeof import("@/modules/planning/agenda");
let org: string;
let autreOrg: string;
let assistante: string;
let koffi: string;

const LUNDI = "2026-10-05";
const acteur = () => ({ userId: assistante, tient: true, gereEquipe: false });

async function compte(nom: string): Promise<string> {
  const [userId, roleId] = [newId(), newId()];
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: "Équipe" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId, status: "actif" });
  return userId;
}
const saisie = (r: Partial<SaisieSuivi> = {}): SaisieSuivi => ({
  libelle: "Relancer le notaire",
  jour: "2026-10-06",
  decision: true,
  rubrique: "administratif",
  evenementId: null,
  responsableUserId: null,
  responsableNom: null,
  echeance: "2026-10-09",
  priorite: "normale",
  resultatAttendu: null,
  observation: null,
  tache: false,
  ...r,
});

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  suivi = await import("@/modules/planning/suivi");
  agenda = await import("@/modules/planning/agenda");
  ({ organizationId: org } = await semerEntreprise(db));
  ({ organizationId: autreOrg } = await semerEntreprise(db, "Autre"));
  assistante = await compte("Assistante");
  koffi = await compte("Koffi");
});
afterAll(async () => fermer());

describe("suivi de la Présidente", () => {
  it("se refuse à qui ne tient pas l'agenda, et à une ligne sans tableau", async () => {
    await expect(suivi.enregistrerSuiviPour(org, { ...acteur(), tient: false }, saisie())).rejects.toThrow(/rôle/);
    await expect(suivi.enregistrerSuiviPour(org, acteur(), saisie({ decision: false, rubrique: null }))).rejects.toThrow(/tableau/);
    await expect(suivi.enregistrerSuiviPour(org, acteur(), saisie({ tache: true }))).rejects.toThrow(/responsable/);
  });

  it("confiée, l'action devient une tâche ; la tâche finie, la ligne est réalisée, et l'inverse", async () => {
    const { id, tache } = await suivi.enregistrerSuiviPour(org, acteur(), saisie({ responsableUserId: koffi, tache: true }));
    expect(tache).toMatch(/^TCH-/);
    expect((await db.select().from(notifications).where(eq(notifications.userId, koffi))).length).toBe(1);
    const lire = async () => (await suivi.decisionsEntre(org, LUNDI, "2026-10-11")).find((l) => l.ligne.id === id)!;
    const statutTache = async () => (await db.select().from(taches).where(eq(taches.numero, tache!)))[0].statut;
    expect(await lire()).toMatchObject({ statut: "en_attente", responsable: "Koffi", tacheNumero: tache });

    await suivi.changerStatutSuiviPour(org, acteur(), id, 1, "realisee");
    expect([await statutTache(), (await lire()).statut]).toEqual(["terminee", "realisee"]);
    await expect(suivi.changerStatutSuiviPour(org, acteur(), id, 1, "bloquee")).rejects.toThrow(/Rechargez/);
    await suivi.changerStatutSuiviPour(org, acteur(), id, 2, "bloquee");
    expect([await statutTache(), (await lire()).statut]).toEqual(["a_faire", "bloquee"]);
    await expect(suivi.enregistrerSuiviPour(org, acteur(), { ...saisie(), id, version: 3 })).rejects.toThrow(/déjà confiée/);

    await suivi.relancerSuiviPour(org, acteur(), id, 3);
    await expect(suivi.relancerSuiviPour(org, acteur(), id, 4)).rejects.toThrow(/aujourd'hui/);
  });

  it("non réalisée, elle revient la semaine suivante ; jamais avant son jour", async () => {
    const plan = async (lundi: string) => (await suivi.planDeSemaine(org, lundi)).length;
    expect([await plan("2026-09-28"), await plan(LUNDI), await plan("2026-10-12")]).toEqual([0, 1, 1]);
  });

  it("la réunion montre ses participants et ce qui en est sorti", async () => {
    const { id: evenementId } = await agenda.enregistrerEvenementPour(
      org,
      acteur(),
      { titre: "Comité", genre: "reunion", mode: "sur_place", debut: new Date("2026-10-06T10:00:00Z"), fin: new Date("2026-10-06T11:00:00Z"), lieu: null, lien: null, participants: [koffi], invites: "Me Kouamé", projetId: null, note: "Budget", confidentiel: false, urgent: false, decaler: false },
      new Date("2026-10-05T07:00:00Z"),
    );
    const { id } = await suivi.enregistrerSuiviPour(org, acteur(), saisie({ libelle: "Valider le budget", decision: false, rubrique: null, evenementId }));
    const lire = async () => suivi.reunionsEntre(org, LUNDI);
    expect(await lire()).toMatchObject([{ participants: ["Koffi", "Me Kouamé"], suites: [{ ligne: { libelle: "Valider le budget" } }] }]);
    await suivi.supprimerSuiviPour(org, acteur(), id, 1);
    expect((await lire())[0].suites).toEqual([]);
    expect(await suivi.reunionsEntre(autreOrg, LUNDI)).toEqual([]);
    expect(await suivi.decisionsEntre(autreOrg, LUNDI, "2026-10-11")).toEqual([]);
  });
});

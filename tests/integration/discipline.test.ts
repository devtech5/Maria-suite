import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, memberships, notifications, rolePermissions, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { lireFiltresListe } from "@/lib/recherche";
import { comptesQuiDecident } from "@/modules/discipline/direction";
import type { ActeurDiscipline } from "@/modules/discipline/regles";
import {
  annulerSanctionPour,
  antecedentsDe,
  cheminPiecePour,
  classerPour,
  contesterPour,
  demanderExplicationsPour,
  dossierPour,
  dossiersSuivis,
  expliquerPour,
  lirePour,
  mesDossiers,
  noterInspectionPour,
  piecesDuDossier,
  remettrePour,
  repondreRecoursPour,
  retirerPour,
  sanctionnerPour,
  signalerPour,
} from "@/modules/discipline/requetes";
import { dossiersDisciplinaires } from "@/modules/discipline/schema";
import { signaturesFiches } from "@/modules/documents/schema";
import { lireRegistre } from "@/modules/documents/visas/registre";
import { creerSalariePour } from "@/modules/personnes/creation";
import { equipeDe } from "@/modules/personnes/equipe";
import { employees } from "@/modules/personnes/schema";
import { ajouterJours, jourLocal, jourSemaine } from "@/modules/presences/calcul";
import { annulerCongePour, demanderCongePour, modifierCongePour, supprimerCongePour } from "@/modules/presences/creation";
import { conges } from "@/modules/presences/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
const H = 3_600_000;
const maintenant = new Date();
const auj = jourLocal(maintenant);

interface Personne {
  userId: string;
  fiche: string;
}
let pdg: Personne, chef: Personne, agent: Personne, autre: Personne, support: Personne;

async function personne(nom: string, superieur: Personne | null, droits: string[] = [], cle?: string): Promise<Personne> {
  const userId = newId();
  const roleId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  await db.insert(roles).values({ id: roleId, organizationId: org, key: cle ?? `essai-${roleId}`, name: nom, isSystem: false });
  if (droits.length) await db.insert(rolePermissions).values(droits.map((permissionKey) => ({ roleId, permissionKey })));
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId, status: "actif" });
  const { id } = await creerSalariePour(org, { nom, poste: "Agent", debut: "2026-01-05", salaireBase: 200_000 }, userId);
  await db.update(employees).set({ userId, superieurId: superieur?.fiche ?? null }).where(eq(employees.id, id));
  return { userId, fiche: id };
}
const acteur = async (p: Personne, plus: Partial<ActeurDiscipline> = {}): Promise<ActeurDiscipline> => ({
  userId: p.userId,
  employeeId: p.fiche,
  equipe: (await equipeDe(org, p.userId)).fiches,
  consulter: false,
  prononcer: false,
  avertir: false,
  ...plus,
});
const direction = () => acteur(pdg, { prononcer: true, consulter: true, avertir: true });
const cloche = async (p: Personne) => (await db.select().from(notifications).where(and(eq(notifications.userId, p.userId), eq(notifications.categorie, "discipline")))).map((n) => `${n.titre} | ${n.corps}`);

const faits = "Insultes répétées devant un client de l'agence.";
const rapport = (fiche: string, plus = {}) => ({ employeeId: fiche, categorie: "comportement", faitsLe: auj, connuLe: auj, lieu: "Accueil", faits, temoins: "Témoin Secret", sanctionProposee: "mise_a_pied_1", ...plus });
const texte = "Les explications ne justifient pas ces propos.";

/** Mène un dossier jusqu'à la décision. */
async function pretADecider(p: Personne): Promise<string> {
  const { id } = await signalerPour(org, await acteur(chef), rapport(p.fiche));
  await demanderExplicationsPour(org, await direction(), id);
  await expliquerPour(org, await acteur(p), id, { mode: "application", texte: "Je regrette, le client m'avait menacé.", assistePar: "" });
  return id;
}
/** Le premier lundi à au moins `n` jours. */
function lundiApres(n: number): string {
  let j = ajouterJours(auj, n);
  while (jourSemaine(j) !== 1) j = ajouterJours(j, 1);
  return j;
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  pdg = await personne("Directrice Essai", null, ["discipline.prononcer", "discipline.consulter"], "pdg");
  support = await personne("Support Essai", pdg, ["discipline.prononcer", "discipline.consulter", "discipline.avertir"], "responsable_informatique-modifie");
  chef = await personne("Chef Essai", pdg);
  agent = await personne("Agent Essai", chef);
  autre = await personne("Autre Essai", pdg);
});
afterAll(async () => fermer());

describe("un dossier disciplinaire sur une vraie base", () => {
  it("suit le règlement de bout en bout, sans rien dire à qui n'a pas à savoir", async () => {
    const { id, numero } = await signalerPour(org, await acteur(chef), rapport(agent.fiche), [{ nom: "photo.jpg", chemin: `${org}/p.jpg`, typeMime: "image/jpeg" }]);
    expect(numero).toMatch(/^DIS-\d{4}-00001$/);
    expect(await cloche(pdg)).toHaveLength(1);
    // Le responsable informatique a tous les droits, pas celui de décider : il n'est pas prévenu.
    expect(await comptesQuiDecident(org)).toEqual([pdg.userId]);
    expect(await cloche(support)).toEqual([]);
    // La personne ne sait rien encore ; un collègue ne voit rien.
    expect(await mesDossiers(org, await acteur(agent))).toEqual([]);
    expect(await dossierPour(org, await acteur(agent), id)).toBeNull();
    expect(await cloche(agent)).toEqual([]);
    expect(await dossiersSuivis(org, await acteur(autre))).toEqual([]);
    expect(await dossiersSuivis(org, await acteur(chef))).toHaveLength(1);

    await expect(demanderExplicationsPour(org, await acteur(chef), id)).rejects.toThrow(/direction/);
    await expect(sanctionnerPour(org, await direction(), id, { sanction: "avertissement", fauteLourde: false, debut: null, fin: null, motifs: texte })).rejects.toThrow(/explications/);
    await demanderExplicationsPour(org, await direction(), id);
    const vu = (await dossierPour(org, await acteur(agent), id))!;
    expect(vu).toMatchObject({ concerne: true, temoins: null, sanctionProposee: null, signaleParNom: null, faits });
    const pieces = await piecesDuDossier(org, (await dossierPour(org, await acteur(chef), id))!);
    expect(pieces).toHaveLength(1);
    expect(await piecesDuDossier(org, vu)).toEqual([]);
    expect(await cheminPiecePour(org, await acteur(agent), pieces[0].id)).toBeNull();
    expect(await cheminPiecePour(org, await acteur(autre), pieces[0].id)).toBeNull();
    expect(await cheminPiecePour(org, await acteur(chef), pieces[0].id)).toBe(`${org}/p.jpg`);

    await expect(expliquerPour(org, await acteur(autre), id, { mode: "oral", texte, assistePar: "" })).rejects.toThrow(/personne concernée/);
    await remettrePour(org, await acteur(agent), id, null);
    await expect(sanctionnerPour(org, await direction(), id, { sanction: "avertissement", fauteLourde: false, debut: null, fin: null, motifs: texte })).rejects.toThrow(/court encore/);
    await expliquerPour(org, await acteur(agent), id, { mode: "oral", texte: "Je regrette, le client m'avait menacé.", assistePar: "Un collègue" });
    expect((await dossierPour(org, await direction(), id))!).toMatchObject({ statut: "explique", explicationsMode: "application", assistePar: "Un collègue" });

    await sanctionnerPour(org, await direction(), id, { sanction: "avertissement", fauteLourde: false, debut: null, fin: null, motifs: texte });
    await expect(sanctionnerPour(org, await direction(), id, { sanction: "licenciement", fauteLourde: false, debut: null, fin: null, motifs: texte })).rejects.toThrow(/deux fois/);
    await expect(classerPour(org, await direction(), id, texte)).rejects.toThrow(/déjà décidé/);
    await lirePour(org, await acteur(agent), id);
    await noterInspectionPour(org, await direction(), id, auj);
    await contesterPour(org, await acteur(agent), id, "Je conteste cet avertissement.");
    await expect(repondreRecoursPour(org, await acteur(chef), id, texte)).rejects.toThrow(/direction/);
    await repondreRecoursPour(org, await direction(), id, "La décision est maintenue.");
    expect((await dossierPour(org, await acteur(agent), id))!).toMatchObject({ statut: "sanctionne", recoursReponse: "La décision est maintenue." });

    // Ni la cloche ni le journal ne disent qui, quoi, ni quelle sanction.
    const dit = [...(await cloche(pdg)), ...(await cloche(chef)), ...(await cloche(agent))].join("\n");
    const journal = JSON.stringify(await db.select({ a: auditLogs.after, b: auditLogs.before }).from(auditLogs).where(eq(auditLogs.entityType, "dossier_disciplinaire")));
    for (const secret of ["Agent Essai", "Insultes", "vertissement écrit", "Témoin"]) {
      expect(dit).not.toContain(secret);
      expect(journal).not.toContain(secret);
    }
  });

  it("personne ne rapporte pour soi, hors de son équipe, ni des faits trop anciens", async () => {
    await expect(signalerPour(org, await acteur(chef), rapport(autre.fiche))).rejects.toThrow(/votre équipe/);
    await expect(signalerPour(org, await acteur(agent), rapport(agent.fiche))).rejects.toThrow(/votre équipe/);
    await expect(signalerPour(org, await direction(), rapport(pdg.fiche))).rejects.toThrow(/votre équipe/);
    const vieux = ajouterJours(auj, -100);
    await expect(signalerPour(org, await acteur(chef), rapport(agent.fiche, { faitsLe: vieux, connuLe: vieux }))).rejects.toThrow(/3 mois/);
  });

  it("un rapport se retire tant que la personne n'a rien reçu", async () => {
    const { id } = await signalerPour(org, await acteur(chef), rapport(agent.fiche));
    await expect(retirerPour(org, await acteur(autre), id)).rejects.toThrow();
    await retirerPour(org, await acteur(chef), id);
    expect(await dossierPour(org, await direction(), id)).toBeNull();
    const suivant = await signalerPour(org, await acteur(chef), rapport(agent.fiche));
    await demanderExplicationsPour(org, await direction(), suivant.id);
    await expect(retirerPour(org, await acteur(chef), suivant.id)).rejects.toThrow(/engagée/);
    await classerPour(org, await direction(), suivant.id, "Les faits ne sont pas établis.");
    expect((await dossierPour(org, await direction(), suivant.id))!.statut).toBe("classe");
  });

  it("sans réponse, la direction décide après 72 heures, pas avant", async () => {
    const { id } = await signalerPour(org, await acteur(chef), rapport(agent.fiche));
    const debut = new Date(maintenant.getTime() - 80 * H);
    await demanderExplicationsPour(org, await direction(), id, debut);
    const fin = await remettrePour(org, await direction(), id, new Date(debut.getTime() + H));
    const decision = { sanction: "avertissement" as const, fauteLourde: false, debut: null, fin: null, motifs: texte };
    await expect(sanctionnerPour(org, await direction(), id, decision, new Date(fin.getTime() - 1))).rejects.toThrow(/court encore/);
    await sanctionnerPour(org, await direction(), id, decision);
    expect((await dossierPour(org, await direction(), id))!.statut).toBe("sanctionne");
  });

  it("la délégation prononce l'avertissement et rien de plus", async () => {
    const id = await pretADecider(agent);
    const delegue = await acteur(chef, { avertir: true });
    const lundi = lundiApres(1);
    await expect(sanctionnerPour(org, delegue, id, { sanction: "mise_a_pied_1", fauteLourde: false, debut: lundi, fin: lundi, motifs: texte })).rejects.toThrow(/délégation/);
    await sanctionnerPour(org, delegue, id, { sanction: "avertissement", fauteLourde: false, debut: null, fin: null, motifs: texte });
    expect((await dossierPour(org, await direction(), id))!.decisionDeleguee).toBe(true);
  });

  it("une mise à pied pose une absence non rémunérée que seule son annulation lève", async () => {
    const lundi = lundiApres(8);
    const conge = await demanderCongePour(org, agent.userId, { employeeId: agent.fiche, nature: "sans_solde", debut: ajouterJours(lundi, 1), fin: ajouterJours(lundi, 1), debutDemi: false, finDemi: false, motif: null }, { accorder: false });
    const id = await pretADecider(agent);
    const decision = { sanction: "mise_a_pied_1" as const, fauteLourde: false, debut: lundi, fin: ajouterJours(lundi, 2), motifs: texte };
    await expect(sanctionnerPour(org, await direction(), id, decision)).rejects.toThrow(/chevauche/);
    expect((await dossierPour(org, await direction(), id))!.statut).toBe("explique");
    await annulerCongePour(org, agent.userId, conge.id, false, auj);

    await sanctionnerPour(org, await direction(), id, decision);
    const [d] = await db.select().from(dossiersDisciplinaires).where(eq(dossiersDisciplinaires.id, id));
    const lire = async () => (await db.select().from(conges).where(eq(conges.id, d.congeId!)))[0];
    expect(await lire()).toMatchObject({ nature: "sans_solde", statut: "approuve", impose: true, motif: null, debut: lundi });
    await expect(annulerCongePour(org, pdg.userId, d.congeId!, true, auj)).rejects.toThrow(/décision/);
    await expect(supprimerCongePour(org, pdg.userId, d.congeId!)).rejects.toThrow(/décision/);
    await expect(modifierCongePour(org, pdg.userId, d.congeId!, { nature: "paye", debut: lundi, fin: lundi, debutDemi: false, finDemi: false, motif: null })).rejects.toThrow(/décision/);

    expect((await antecedentsDe(org, agent.fiche, "", auj)).map((a) => a.id)).toContain(id);
    await annulerSanctionPour(org, await direction(), id, "Un témoin est revenu sur sa version.");
    expect((await lire()).statut).toBe("annule");
    expect((await antecedentsDe(org, agent.fiche, "", auj)).map((a) => a.id)).not.toContain(id);
  });

  it("le registre des signatures tait ces lettres à qui le tient sans suivre les dossiers", async () => {
    await db.insert(signaturesFiches).values({ id: newId(), organizationId: org, type: "demande_explications", fiche: newId(), numero: "DIS-X", titre: "Dossier confidentiel", lien: "/", empreinte: "x", place: "salarie", qualite: "Le collaborateur", nom: "Agent Essai", userId: agent.userId, mode: "tapee", trace: "Agent", signeLe: new Date() });
    const lu = async (p: Personne, tout: boolean, discipline?: boolean) => (await lireRegistre(org, p.userId, tout, lireFiltresListe({}), null, discipline)).documents.length;
    expect(await lu(autre, true)).toBe(0);
    expect(await lu(pdg, true, true)).toBe(1);
    expect(await lu(agent, false)).toBe(1);
  });
});

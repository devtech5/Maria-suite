import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles } from "@/db/schema";
import { newId } from "@/lib/ids";
import { notifications } from "@/modules/communication/schema";
import { contexteAbsences } from "@/modules/paie/creation";
import { creerSalariePour } from "@/modules/personnes/creation";
import { ajouterJours, jourLocal, jourSemaine } from "@/modules/presences/calcul";
import { ajouterFeriePour, demanderCongePour, feriesEntre, reglagesDe, retirerFeriePour } from "@/modules/presences/creation";
import { annulerNotePour, enregistrerNotePour, listerNotes, publierNotePour, supprimerNotePour } from "@/modules/presences/notes";
import { texteNote } from "@/modules/presences/notes-regles";
import { listerFeries, registre } from "@/modules/presences/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
/** Le mardi de la semaine prochaine, et son lendemain : deux jours travaillés. */
let mardi: string;
let mercredi: string;

const note = (du: string, au = du) => ({ du, au, libelle: "Journée accordée", ...texteNote(du, au, null) });

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: "proprietaire", name: "Propriétaire" });
  await db.insert(memberships).values({ organizationId: org, userId: user, roleId, status: "actif", isOwner: true });
  const jour = jourLocal(new Date());
  mardi = ajouterJours(jour, 9 - jourSemaine(jour));
  mercredi = ajouterJours(mardi, 1);
});
afterAll(async () => fermer());

describe("note de service en base", () => {
  it("préparée, elle ne change rien ; publiée, le jour est férié partout et chacun est prévenu ; annulée, il redevient ordinaire", async () => {
    const { id: salarie } = await creerSalariePour(org, { nom: "Awa Test", poste: "Comptable", debut: "2026-01-05", salaireBase: 300_000 }, user);
    // Mercredi est déjà férié à la main : la note n'y touche pas.
    await ajouterFeriePour(org, user, mercredi, "Fête locale");
    const id = await enregistrerNotePour(org, user, note(mardi, mercredi));
    expect((await feriesEntre(org, mardi, mardi)).size).toBe(0);
    expect(await listerNotes(org, false)).toEqual([]);

    const { numero } = await publierNotePour(org, user, id);
    expect(numero).toMatch(/^NDS-\d{4}-00001$/);
    expect([...(await feriesEntre(org, mardi, mercredi))]).toEqual(expect.arrayContaining([[mardi, "Journée accordée"], [mercredi, "Fête locale"]]));
    await expect(publierNotePour(org, user, id)).rejects.toThrow(/déjà publiée/);

    const r = await reglagesDe(org);
    const { lignes } = await registre(org, mardi, mardi, r, mercredi, "12:00");
    expect(lignes.find((l) => l.salarie.id === salarie)).toMatchObject({ absences: 0, jours: [{ etat: "ferie", libelle: "Journée accordée" }] });
    expect((await contexteAbsences(org, mardi.slice(0, 7))).options.feries.has(mardi)).toBe(true);
    await expect(demanderCongePour(org, user, { employeeId: salarie, nature: "sans_solde", debut: mardi, fin: mardi, debutDemi: false, finDemi: false, motif: null }, { accorder: true })).rejects.toThrow(/fériés/);
    const recues = await db.select().from(notifications).where(and(eq(notifications.organizationId, org), eq(notifications.userId, user)));
    expect(recues.map((n) => n.lien)).toEqual([`/imprimer/note-service/${id}`]);

    const pose = (await listerFeries(org, Number(mardi.slice(0, 4)))).find((f) => f.jour === mardi)!;
    await expect(retirerFeriePour(org, user, pose.id)).rejects.toThrow(/note de service/);

    await expect(annulerNotePour(org, user, id, " ")).rejects.toThrow(/motif/);
    await annulerNotePour(org, user, id, "Report");
    expect([...(await feriesEntre(org, mardi, mercredi))]).toEqual([[mercredi, "Fête locale"]]);
    expect(await listerNotes(org, false)).toMatchObject([{ statut: "annulee", numero, motifAnnulation: "Report" }]);
  });

  it("une note en attente se corrige et se supprime ; une note publiée, non", async () => {
    const id = await enregistrerNotePour(org, user, note(mardi));
    await enregistrerNotePour(org, user, { ...note(mardi), libelle: "Autre nom" }, id);
    expect((await listerNotes(org, true, id))[0].libelle).toBe("Autre nom");
    await supprimerNotePour(org, user, id);
    expect(await listerNotes(org, true, id)).toEqual([]);

    const autre = await enregistrerNotePour(org, user, note(mardi));
    await publierNotePour(org, user, autre);
    await expect(enregistrerNotePour(org, user, note(mardi), autre)).rejects.toThrow(/déjà publiée/);
    await expect(supprimerNotePour(org, user, autre)).rejects.toThrow(/déjà publiée/);
  });
});

import "server-only";

import { after } from "next/server";
import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import { rapport } from "@/lib/rapports/registre";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { notifier } from "@/modules/communication/notifications";
import { libelleMois } from "@/modules/paie/calcul";

import {
  NOTE_MAX,
  SECTIONS_DOSSIER,
  bornesDuMois,
  echeanceDossier,
  moisARappeler,
  moisPresentes,
  moisValide,
  refusTransmission,
  situationDossier,
  type ContenuDossier,
  type EtatDossier,
  type SituationDossier,
} from "./dossier-regles";
import { dossiersMensuels } from "./dossier-schema";

const lienDossier = (mois: string) => `/comptabilite/dossiers/${mois}`;

/** Calcule les états du dossier d'un mois. Un état en panne n'emporte pas les autres. */
export async function calculerContenu(organizationId: string, mois: string): Promise<ContenuDossier> {
  const { du, au } = bornesDuMois(mois);
  return Promise.all(
    SECTIONS_DOSSIER.flatMap((s) => s.rapports).map(async (cle): Promise<EtatDossier> => {
      const definition = rapport(cle);
      if (!definition) throw new Error(`Rapport du dossier introuvable : ${cle}`);
      try {
        return { cle, titre: definition.titre, resultat: await definition.executer(organizationId, { du: definition.periode === "situation" ? au : du, au }) };
      } catch (erreur) {
        console.error(`Dossier mensuel ${mois}, état ${cle}`, erreur);
        return { cle, titre: definition.titre, resultat: null };
      }
    }),
  );
}

const dossierDu = (organizationId: string, mois: string) =>
  and(eq(dossiersMensuels.organizationId, organizationId), eq(dossiersMensuels.mois, mois), isNull(dossiersMensuels.deletedAt));

export interface DossierMensuel {
  mois: string;
  note: string;
  contenu: ContenuDossier;
  transmisLe: Date | null;
  transmisPar: string | null;
  situation: SituationDossier;
}

/** Le dossier d'un mois : figé s'il est transmis, calculé à l'instant sinon. */
export async function dossierMensuel(organizationId: string, mois: string, aujourdhui: string): Promise<DossierMensuel> {
  const [d] = await db.select().from(dossiersMensuels).where(dossierDu(organizationId, mois));
  const transmis = Boolean(d?.transmisLe);
  return {
    mois,
    note: d?.note ?? "",
    contenu: transmis && d.contenu ? d.contenu : await calculerContenu(organizationId, mois),
    transmisLe: d?.transmisLe ?? null,
    transmisPar: transmis ? d.transmisParNom : null,
    situation: situationDossier(mois, transmis, aujourdhui),
  };
}

export interface LigneDossier {
  mois: string;
  echeance: string;
  transmisLe: Date | null;
  transmisPar: string | null;
  situation: SituationDossier;
}

/** Tous les mois depuis la première écriture, chacun avec l'état de son dossier. */
export async function listerDossiers(organizationId: string, aujourdhui: string): Promise<LigneDossier[]> {
  const [[premiere], connus] = await Promise.all([
    db.execute<{ mois: string | null }>(sql`select to_char(min(date_ecriture), 'YYYY-MM') as mois from ecritures where organization_id = ${organizationId}`),
    db
      .select({ mois: dossiersMensuels.mois, transmisLe: dossiersMensuels.transmisLe, transmisPar: dossiersMensuels.transmisParNom })
      .from(dossiersMensuels)
      .where(and(eq(dossiersMensuels.organizationId, organizationId), isNull(dossiersMensuels.deletedAt)))
      .orderBy(desc(dossiersMensuels.mois)),
  ]);
  const parMois = new Map(connus.map((d) => [d.mois, d]));
  return moisPresentes(premiere?.mois ?? aujourdhui.slice(0, 7), aujourdhui).map((mois) => {
    const d = parMois.get(mois);
    return {
      mois,
      echeance: echeanceDossier(mois),
      transmisLe: d?.transmisLe ?? null,
      transmisPar: d?.transmisLe ? d.transmisPar : null,
      situation: situationDossier(mois, Boolean(d?.transmisLe), aujourdhui),
    };
  });
}

function verifier(mois: string, note: string): string {
  if (!moisValide(mois)) throw new Error("Mois inconnu.");
  const propre = note.replace(/\r\n/g, "\n").trim();
  if (propre.length > NOTE_MAX) throw new Error("La note est trop longue : 8 000 caractères au plus.");
  return propre;
}

export async function enregistrerNotePour(organizationId: string, userId: string, mois: string, saisie: string): Promise<void> {
  const note = verifier(mois, saisie);
  const [d] = await db
    .insert(dossiersMensuels)
    .values({ id: newId(), organizationId, mois, note })
    .onConflictDoUpdate({
      target: [dossiersMensuels.organizationId, dossiersMensuels.mois],
      set: { note, updatedAt: new Date(), version: sql`${dossiersMensuels.version} + 1` },
      setWhere: isNull(dossiersMensuels.transmisLe),
    })
    .returning({ id: dossiersMensuels.id });
  if (!d) throw new Error("Ce dossier est transmis : reprenez-le avant de modifier la note.");
  await tracerPour(organizationId, userId, { action: "dossier.note", entite: "dossier_mensuel", entiteId: d.id, apres: { mois } });
}

/**
 * Fige les états et la note, et prévient la direction. Un état qui n'a pas pu
 * être calculé arrête la transmission : un dossier incomplet ne part pas.
 */
export async function transmettrePour(
  organizationId: string,
  auteur: { userId: string; nom: string },
  mois: string,
  saisie: string,
  aujourdhui: string,
): Promise<void> {
  const note = verifier(mois, saisie);
  const refus = refusTransmission(mois, note, aujourdhui);
  if (refus) throw new Error(refus);
  const contenu = await calculerContenu(organizationId, mois);
  const manquant = contenu.find((e) => e.resultat === null);
  if (manquant) throw new Error(`L'état « ${manquant.titre} » n'a pas pu être calculé. Réessayez.`);
  const fige = { note, contenu, transmisLe: new Date(), transmisParUserId: auteur.userId, transmisParNom: auteur.nom };
  const [d] = await db
    .insert(dossiersMensuels)
    .values({ id: newId(), organizationId, mois, ...fige })
    .onConflictDoUpdate({
      target: [dossiersMensuels.organizationId, dossiersMensuels.mois],
      set: { ...fige, updatedAt: new Date(), version: sql`${dossiersMensuels.version} + 1` },
      setWhere: isNull(dossiersMensuels.transmisLe),
    })
    .returning({ id: dossiersMensuels.id });
  if (!d) throw new Error("Ce dossier est déjà transmis.");
  await tracerPour(organizationId, auteur.userId, { action: "dossier.transmettre", entite: "dossier_mensuel", entiteId: d.id, apres: { mois } });
  const lecteurs = await utilisateursAyantDroit(organizationId, "comptabilite.ecriture.consulter");
  await notifier(
    organizationId,
    lecteurs.filter((u) => u !== auteur.userId),
    { categorie: "comptabilite", titre: `Dossier financier de ${libelleMois(mois)}`, corps: `Transmis par ${auteur.nom} : huit états et la note de recommandations.`, lien: lienDossier(mois) },
  );
}

/** Rouvre un dossier transmis : ses états se recalculent, il faudra le transmettre de nouveau. */
export async function reprendrePour(organizationId: string, userId: string, mois: string): Promise<void> {
  const [d] = await db
    .update(dossiersMensuels)
    .set({ transmisLe: null, transmisParUserId: null, transmisParNom: null, contenu: null, updatedAt: new Date(), version: sql`${dossiersMensuels.version} + 1` })
    .where(and(dossierDu(organizationId, mois), sql`${dossiersMensuels.transmisLe} is not null`))
    .returning({ id: dossiersMensuels.id });
  if (!d) throw new Error("Ce dossier n'est pas transmis.");
  await tracerPour(organizationId, userId, { action: "dossier.reprendre", entite: "dossier_mensuel", entiteId: d.id, apres: { mois } });
}

// --------------------------------------------------------------- relance

/**
 * Relance ceux qui tiennent la comptabilité quand le dossier du mois précédent
 * n'est pas transmis, puis chaque semaine. La ligne se marque dans la requête
 * qui la choisit : deux processus simultanés ne relancent pas deux fois.
 */
export async function relancerDossierPour(organizationId: string, aujourdhui: string): Promise<boolean> {
  const mois = moisARappeler(aujourdhui);
  if (!mois) return false;
  const { du, au } = bornesDuMois(mois);
  const poses = await db.execute<{ id: string }>(sql`
    insert into dossiers_mensuels (id, organization_id, mois, rappele_le)
    select ${newId()}::uuid, ${organizationId}::uuid, ${mois}, now()
    where exists (select 1 from ecritures where organization_id = ${organizationId} and date_ecriture between ${du}::date and ${au}::date)
    on conflict (organization_id, mois) do update set rappele_le = now()
      where dossiers_mensuels.transmis_le is null and dossiers_mensuels.deleted_at is null
        and (dossiers_mensuels.rappele_le is null or dossiers_mensuels.rappele_le < now() - interval '7 days')
    returning id
  `);
  if (poses.length === 0) return false;
  await notifier(organizationId, await utilisateursAyantDroit(organizationId, "comptabilite.ecriture.enregistrer"), {
    categorie: "comptabilite",
    titre: `Dossier financier de ${libelleMois(mois)} à transmettre`,
    corps: `À remettre à la direction avant le ${echeanceDossier(mois).split("-").reverse().join("/")}. Les états sont prêts : relisez-les et rédigez la note.`,
    lien: lienDossier(mois),
  });
  return true;
}

const PAS_MS = 60 * 60_000;
const verifiees = new Map<string, number>();

/** Relance APRÈS la réponse, au plus une vérification par heure et par processus. */
export function relancerDossierApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("comptabilite")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    relancerDossierPour(organizationId, new Date().toISOString().slice(0, 10)).then(
      () => undefined,
      (erreur) => console.error("Relance du dossier mensuel", erreur),
    ),
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { IconeDossier } from "@/components/archives/icones";
import { ChoixFichiers } from "@/components/ui/fichiers";
import { FormulaireRepliable } from "@/components/ui/operations";
import { CLASSE_CHAMP, EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { lireFiltresListe } from "@/lib/recherche";
import { stockageConfigure } from "@/lib/stockage";
import { TAILLE_MAX_FICHIER_DOSSIER } from "@/lib/taille-fichiers";
import { archiver, creerDossier, modifierDossier } from "@/modules/archives/actions";
import { ACCEPT_ARCHIVES, contenusLibres, LIBELLE_CONTENU, PROFONDEUR_MAX_DOSSIERS, resumeDepot, resumeVisibilite } from "@/modules/archives/calcul";
import { archivesDuDossier, dossiersVisibles, membresEntreprise } from "@/modules/archives/requetes";
import { bonsPourArchives } from "@/modules/tresorerie/requetes";

import { affichee } from "../../affichage";
import { ListeArchives } from "../../liste-archives";
import { ChampsDossier } from "../champs-dossier";
import { GrilleDossiers } from "../grille-dossiers";
import { RenommerDossier } from "../renommer-dossier";
import { BonsDuDossier, DeposerPreuve } from "./bons-dossier";
import { SupprimerDossier } from "./supprimer-dossier";

export const metadata: Metadata = { title: "Dossier partagé" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PageDossier({ params, searchParams }: PageProps<"/archives/dossiers/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const session = await exigerEntreprise();
  const filtres = lireFiltresListe(await searchParams);
  const [gestionnaire, deposer, tenir, administrerBons] = await Promise.all([
    peut("archives.dossier.gerer"),
    peut("archives.deposer"),
    peut("tresorerie.caisse.tenir"),
    peut("tresorerie.bon.administrer"),
  ]);

  // Un dossier masqué pour cette personne n'existe pas pour elle : 404, pas « accès refusé ».
  const tous = await dossiersVisibles(session.organizationId, session.userId, gestionnaire);
  const dossier = tous.find((d) => d.id === id);
  if (!dossier) notFound();

  const parDossier = new Map(tous.map((d) => [d.id, d]));
  const branche: typeof tous = [];
  for (let p = dossier.parentId ? parDossier.get(dossier.parentId) : undefined; p && branche.length < PROFONDEUR_MAX_DOSSIERS; p = p.parentId ? parDossier.get(p.parentId) : undefined) {
    branche.unshift(p);
  }
  const parent = branche.at(-1) ?? null;
  const sousDossiers = tous.filter((d) => d.parentId === id);

  const caisse = tenir || administrerBons;
  const [contenu, membres, bons] = await Promise.all([
    dossier.contenu === "bons_caisse" ? Promise.resolve([]) : archivesDuDossier(session.organizationId, id),
    gestionnaire ? membresEntreprise(session.organizationId) : Promise.resolve([]),
    dossier.contenu === "libre"
      ? Promise.resolve([])
      : bonsPourArchives(session.organizationId, { decaissesSeulement: dossier.contenu === "preuves_bons_caisse", q: filtres.q }),
  ]);

  const regle = { visibilite: dossier.visibilite, depotOuvert: dossier.depotOuvert, designes: dossier.designes.map((m) => m.userId), deposants: dossier.deposants.map((m) => m.userId) };
  const depotPermis = (deposer || gestionnaire) && dossier.peutDeposer && stockageConfigure();
  const masque = !dossier.visibiliteHeritee && dossier.visibilite === "selection" && dossier.designes.length === 0;
  const peutSousDossier = gestionnaire && dossier.contenu === "libre" && branche.length + 1 < PROFONDEUR_MAX_DOSSIERS;
  const automatique = dossier.contenu !== "libre";
  // Preuves : qui tient la caisse justifie tout bon ; un collaborateur, les siens.
  const justifiables =
    dossier.contenu === "preuves_bons_caisse" && stockageConfigure()
      ? bons.filter((b) => caisse || b.demandeParUserId === session.userId)
      : [];
  const enAttente = bons.filter((b) => b.preuveAttendue);

  return (
    <>
      <nav aria-label="Emplacement" className="mb-2 flex flex-wrap items-center gap-1 text-sm">
        <Link href="/archives/dossiers" className="text-marque-600 hover:underline">
          ← Dossiers partagés
        </Link>
        {branche.map((b) => (
          <span key={b.id} className="flex items-center gap-1">
            <span className="text-[var(--encre-faible)]">›</span>
            <Link href={`/archives/dossiers/${b.id}`} className="text-marque-600 hover:underline">
              {b.nom}
            </Link>
          </span>
        ))}
      </nav>

      <EnTetePage
        titre={dossier.nom}
        sousTitre={dossier.description ?? (automatique ? LIBELLE_CONTENU[dossier.contenu].aide : undefined)}
        actions={
          <>
            {depotPermis && (
              <FormulaireRepliable libelle="Déposer ici" titre={`Déposer dans « ${dossier.nom} »`} action={archiver}>
                <input type="hidden" name="dossierId" value={dossier.id} />
                <div className="space-y-3">
                  <ChoixFichiers libelle="Fichiers" accept={ACCEPT_ARCHIVES} reduirePhotos={false} tailleMax={TAILLE_MAX_FICHIER_DOSSIER} requis />
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Titre (fichier seul)</span>
                    <input name="titre" maxLength={160} placeholder="Sinon, le nom du fichier" className={CLASSE_CHAMP} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Description</span>
                    <input name="description" maxLength={1000} className={CLASSE_CHAMP} />
                  </label>
                </div>
              </FormulaireRepliable>
            )}
            {justifiables.length > 0 && <DeposerPreuve bons={justifiables} />}
            {peutSousDossier && (
              <FormulaireRepliable libelle="Nouveau sous-dossier" titre={`Nouveau sous-dossier dans « ${dossier.nom} »`} action={creerDossier}>
                <input type="hidden" name="parentId" value={dossier.id} />
                <ChampsDossier membres={membres} parent={dossier.nom} contenusDisponibles={contenusLibres(tous)} />
              </FormulaireRepliable>
            )}
            {gestionnaire && <RenommerDossier dossier={dossier} />}
            {gestionnaire && (
              <FormulaireRepliable
                libelle="Visibilité et réglages"
                titre="Réglages du dossier"
                action={modifierDossier.bind(null, dossier.id)}
              >
                <ChampsDossier
                  membres={membres}
                  parent={parent?.nom}
                  initial={{
                    nom: dossier.nom,
                    description: dossier.description,
                    visibilite: dossier.visibilite,
                    visibiliteHeritee: dossier.visibiliteHeritee,
                    depotOuvert: dossier.depotOuvert,
                    designes: regle.designes,
                    deposants: regle.deposants,
                    contenu: dossier.contenu,
                  }}
                />
              </FormulaireRepliable>
            )}
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <IconeDossier id={dossier.id} rang={dossier.rang} masque={masque} vide={contenu.length === 0 && sousDossiers.length === 0 && bons.length === 0} className="mr-1 h-9 w-auto" />
        {gestionnaire && dossier.visibiliteHeritee && <Pastille>{`Visible comme « ${parent?.nom ?? "le parent"} »`}</Pastille>}
        {gestionnaire && !dossier.visibiliteHeritee && (
          <Pastille ton={masque ? "danger" : dossier.visibilite === "tous" ? "valide" : "neutre"}>
            {resumeVisibilite(regle)}
          </Pastille>
        )}
        {automatique ? (
          <Pastille ton="marque">{LIBELLE_CONTENU[dossier.contenu].titre}</Pastille>
        ) : (
          <>
            <Pastille ton={dossier.depotOuvert || dossier.deposants.length > 0 ? "marque" : "neutre"}>{resumeDepot(regle)}</Pastille>
            {depotPermis && !gestionnaire && <Pastille ton="valide">Vous pouvez y déposer</Pastille>}
            {!depotPermis && !gestionnaire && <Pastille>Lecture seule pour vous</Pastille>}
          </>
        )}
        {gestionnaire && !automatique && dossier.deposants.length > 0 && !dossier.depotOuvert && (
          <span className="text-xs text-[var(--encre-douce)]">Déposent : {dossier.deposants.map((m) => m.nom).join(", ")}</span>
        )}
        {gestionnaire && !dossier.visibiliteHeritee && dossier.visibilite === "selection" && dossier.designes.length > 0 && (
          <span className="text-xs text-[var(--encre-douce)]">Ouvert à : {dossier.designes.map((m) => m.nom).join(", ")}</span>
        )}
      </div>

      {sousDossiers.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-[var(--encre-douce)]">Sous-dossiers</h2>
          <GrilleDossiers dossiers={sousDossiers} gestionnaire={gestionnaire} />
        </section>
      )}

      {dossier.contenu === "bons_caisse" && (
        <section>
          <Recherche
            chemin={`/archives/dossiers/${dossier.id}`}
            valeur={filtres.q}
            placeholder="Numéro, bénéficiaire, motif, caisse, demandeur…"
            resultats={filtres.q ? `${bons.length} bon${bons.length > 1 ? "s" : ""}` : undefined}
          />
          {bons.length === 0 ? (
            <EtatVide
              titre={filtres.q ? "Aucun bon ne répond" : "Aucun bon de caisse"}
              message={filtres.q ? "Retirez un mot de la recherche." : "Les bons de caisse demandés dans la Trésorerie s'afficheront ici d'eux-mêmes."}
              actions={gestionnaire && !filtres.q ? <SupprimerDossier dossierId={dossier.id} nom={dossier.nom} retour={parent ? `/archives/dossiers/${parent.id}` : undefined} /> : undefined}
            />
          ) : (
            <BonsDuDossier bons={bons} />
          )}
        </section>
      )}

      {dossier.contenu === "preuves_bons_caisse" && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-[var(--encre-douce)]">
            Bons décaissés en attente de preuve {enAttente.length > 0 && <span className="chiffres text-alerte-600">({enAttente.length})</span>}
          </h2>
          {enAttente.length === 0 ? (
            <p className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--encre-faible)]">
              Tous les bons décaissés ont leur facture ou leur reçu.
            </p>
          ) : (
            <BonsDuDossier bons={enAttente} />
          )}
          <h2 className="mt-6 mb-2 text-sm font-semibold text-[var(--encre-douce)]">Factures et reçus déposés</h2>
        </section>
      )}

      {dossier.contenu !== "bons_caisse" &&
        (contenu.length === 0 ? (
          <EtatVide
            titre={dossier.contenu === "preuves_bons_caisse" ? "Aucune preuve déposée" : sousDossiers.length > 0 ? "Aucun fichier à ce niveau" : "Dossier vide"}
            message={
              dossier.contenu === "preuves_bons_caisse"
                ? "Après le décaissement d'un bon, son demandeur dépose ici la facture ou le reçu, depuis ce dossier ou depuis la Caisse de dépenses."
                : depotPermis
                  ? "Déposez-y les fichiers à partager avec les membres qui voient ce dossier."
                  : "Rien n'a encore été déposé dans ce dossier."
            }
            actions={
              gestionnaire && sousDossiers.length === 0 ? (
                <SupprimerDossier dossierId={dossier.id} nom={dossier.nom} retour={parent ? `/archives/dossiers/${parent.id}` : undefined} />
              ) : undefined
            }
          />
        ) : (
          <ListeArchives archives={contenu.map(affichee)} mode="dossier" moi={session.userId} peutGerer={deposer} />
        ))}

      <p className="mt-5 max-w-[70ch] text-xs text-[var(--encre-faible)]">
        Chaque ouverture d&apos;une archive est journalisée. Masquer le dossier à un membre lui retire l&apos;accès aux
        archives des autres, et à ses sous-dossiers ; celles qu&apos;il y a lui-même déposées restent dans son espace.
      </p>
    </>
  );
}

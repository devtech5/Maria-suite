import type { Metadata } from "next";
import Link from "next/link";

import { EditeurDemande } from "@/components/signatures/editeur";
import { DocumentSuivi, GestesDemande, SignatairesSuivi } from "@/components/signatures/suivi";
import { EtatVide, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { urlAbsolue } from "@/lib/liens-publics";
import { detailDemande } from "@/modules/documents/signatures/donnees";
import { messageInvitation } from "@/modules/documents/signatures/messages";
import { appareilLisible, CODE_ESSAIS_MAX, enCours, etatSignataire, EVENEMENTS, LIBELLE_STATUT, TON_STATUT, type TypeEvenement } from "@/modules/documents/signatures/regles";
import { membresActifs } from "@/modules/projets/requetes";

export const metadata: Metadata = { title: "Demande de signature" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" });
const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Abidjan" });

/**
 * Une demande de signature. En brouillon, elle se prépare ici : signataires,
 * ordre, zones posées sur le document. Partie, elle se suit : où en est
 * chacun, ce qui s'est passé, et le PDF signé une fois tout le monde passé.
 */
export default async function PageDemandeSignature({ params }: PageProps<"/documents/signatures/[id]">) {
  const { id } = await params;
  const session = await exigerEntreprise();
  const detail = UUID.test(id) ? await detailDemande(session.organizationId, id, { userId: session.userId, nom: session.nom, administre: await peut("documents.gerer") }) : null;
  if (!detail) return <EtatVide titre="Demande introuvable" message="Elle n'existe pas, ou elle ne vous concerne pas." />;
  const { demande: d, equipe } = detail;

  const retour = (
    <Link href="/documents/signatures" className="text-sm text-[var(--encre-douce)] hover:underline">
      ← Signatures
    </Link>
  );

  if (d.statut === "brouillon") {
    return (
      <>
        {retour}
        <h1 className="mb-5 mt-1 text-xl font-bold tracking-tight">Faire signer « {detail.document} »</h1>
        <EditeurDemande
          demandeId={d.id}
          pages={d.pages ?? 1}
          membres={await membresActifs(session.organizationId)}
          moi={session.userId}
          initial={{
            mode: d.mode,
            echeance: d.expireLe.toISOString().slice(0, 10),
            relanceJours: d.relanceJours,
            codeSecurite: d.codeSecurite,
            message: d.message ?? "",
            signataires: equipe.map((s) => ({ id: s.id, nom: s.nom, fonction: s.fonction, userId: s.userId, email: s.email, telephone: s.telephone })),
            zones: detail.zones,
          }}
        />
      </>
    );
  }

  const ouverte = enCours(d.statut) && d.expireLe > new Date();
  const statut = enCours(d.statut) && !ouverte ? "expiree" : d.statut;
  const suivis = equipe.map((s) => {
    const quand = s.signeLe ?? s.refuseLe ?? s.consulteLe ?? s.relanceLe ?? s.inviteLe;
    const lien = s.jeton ? urlAbsolue(`/signer/${s.jeton}`) : null;
    return {
      id: s.id,
      nom: s.nom,
      fonction: s.fonction,
      interne: s.interne,
      moi: s.userId === session.userId,
      email: s.email,
      telephone: s.telephone,
      etat: etatSignataire(s),
      quand: quand && MOMENT.format(quand),
      motifRefus: s.motifRefus,
      lien,
      message: lien && messageInvitation({ nom: s.nom, entreprise: detail.entreprise, demandeur: detail.demandeur, document: detail.document, expireLe: d.expireLe, lien, message: d.message, avecCode: s.codeChiffre !== null }),
      code: s.code,
      codeBloque: s.codeEchecs >= CODE_ESSAIS_MAX,
    };
  });

  return (
    <>
      {retour}
      <div className="mb-5 mt-1 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">{detail.document}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--encre-douce)]">
            <span className="chiffres">{d.reference}</span>
            <Pastille ton={TON_STATUT[statut]}>{LIBELLE_STATUT[statut]}</Pastille>
            <span>
              demandé par {detail.demandeur}
              {d.signeeLe ? `, signé par tous le ${JOUR.format(d.signeeLe)}` : `, à signer avant le ${JOUR.format(d.expireLe)}`}
            </span>
          </p>
          {d.archiveNumero && detail.gere && (
            <p className="mt-1 text-sm text-[var(--encre-douce)]">
              Archivé sous <span className="chiffres">{d.archiveNumero}</span>, rubrique « Documents signés » de l&apos;espace du demandeur.
            </p>
          )}
          {d.motifAnnulation && <p className="mt-1 text-sm text-[var(--encre-douce)]">Annulée : {d.motifAnnulation}</p>}
        </div>
      </div>

      {d.cheminOriginal ? (
        <GestesDemande demandeId={d.id} reference={d.reference} ouverte={ouverte} reprenable={ouverte || statut === "expiree"} signee={d.statut === "signee"} gere={detail.gere} />
      ) : (
        <p className="rounded-xl bg-[var(--surface-creuse)] px-4 py-3 text-sm">Ancienne demande, d&apos;avant la signature à l&apos;écran : elle se lit, et ne se signe plus. Préparez-en une nouvelle au besoin.</p>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-5">
          <section>
            <h2 className="mb-2 text-sm font-bold">Signataires</h2>
            <SignatairesSuivi signataires={suivis} ouverte={ouverte && d.cheminOriginal !== null} sequentiel={d.mode === "sequentiel"} />
          </section>
          <section>
            <h2 className="mb-2 text-sm font-bold">Piste d&apos;audit</h2>
            <ol className="space-y-3 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
              {detail.evenements.map((e, i) => (
                <li key={i} className="text-sm">
                  <p>
                    <span className="font-semibold">{EVENEMENTS[e.type as TypeEvenement] ?? e.type}</span> · {e.acteur}
                  </p>
                  {e.detail && <p className="text-[var(--encre-douce)]">{e.detail}</p>}
                  <p className="chiffres text-xs text-[var(--encre-faible)]">{[MOMENT.format(e.le), e.adresseIp && `IP ${e.adresseIp}`, e.appareil && appareilLisible(e.appareil)].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
        {d.cheminOriginal && (
          <section className="min-w-0">
            <DocumentSuivi demandeId={d.id} statut={d.statut} marques={detail.marques} />
          </section>
        )}
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { CarteIndicateur, EnTetePage, EtatVide, Pastille, Tableau, Td, Th, type TonPastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtEntier } from "@/lib/format";
import {
  GENRES_CHARGE,
  GENRES_CHARGE_PLURIEL,
  LIBELLES_ETAT_ECHEANCE,
  libelleMois,
  moisDe,
  moisPrecedent,
  moisSuivant,
  PERIODICITES,
  totauxChargesFixes,
  type EtatEcheanceMois,
  type GenreCharge,
} from "@/modules/tresorerie/charges";
import { chargesFixesDuMois, salairesDuMois } from "@/modules/tresorerie/requetes-charges";
import { symboleCourt, symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Point des charges fixes" };

const TON: Record<EtatEcheanceMois, TonPastille> = {
  sans_echeance: "neutre",
  a_preparer: "alerte",
  en_retard: "danger",
  preparee: "marque",
  payee: "valide",
  ecartee: "neutre",
};

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const BOUTON = "h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]";

/**
 * Point des charges fixes : ce que l'entreprise doit chaque mois, quoi
 * qu'elle vende — les salaires, les abonnements, les factures récurrentes,
 * le loyer, les assurances. Pour le mois choisi : combien, ce qui est déjà
 * payé, ce qui reste, et ce qui est en retard.
 */
export default async function PageChargesFixes({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const session = await exigerEntreprise();
  if (!(await peut("tresorerie.consulter"))) redirect("/tresorerie/caisse");

  const aujourdhui = new Date().toISOString().slice(0, 10);
  const courant = moisDe(aujourdhui);
  const { mois: demande } = await searchParams;
  const mois = demande && /^\d{4}-\d{2}$/.test(demande) ? demande : courant;

  const [charges, salaires] = await Promise.all([chargesFixesDuMois(session.organizationId, mois, aujourdhui), salairesDuMois(session.organizationId, mois)]);
  const totaux = totauxChargesFixes(charges.map((c) => ({ genre: c.genre, equivalentMensuel: c.equivalentMensuel, montant: c.montant, etat: c.etatMois })));
  // Les salaires du mois : la paie si elle existe, sinon les salaires de base en ordre de grandeur.
  const salairesMois = salaires.paie ? salaires.paie.coutEmployeur : salaires.salairesDeBase;
  const salairesPayes = salaires.paie?.netPaye ?? 0;
  const salairesRestent = salaires.paie ? salaires.paie.net - salaires.paie.netPaye : salaires.salairesDeBase;
  const enRetard = charges.filter((c) => c.etatMois === "en_retard");
  const parGenre = (Object.keys(GENRES_CHARGE) as GenreCharge[]).map((g) => ({ genre: g, charges: charges.filter((c) => c.genre === g) })).filter((g) => g.charges.length > 0);
  const lien = (m: string) => `/tresorerie/charges/fixes${m === courant ? "" : `?mois=${m}`}`;

  return (
    <>
      <EnTetePage
        titre="Point des charges fixes"
        sousTitre="Salaires, abonnements, factures récurrentes, loyer et assurances : ce que le mois doit, ce qui est payé, ce qui reste"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/tresorerie/charges" className={BOUTON}>
              ← Toutes les charges
            </Link>
            <nav className="flex items-center gap-1" aria-label="Changer de mois">
              <Link href={lien(moisPrecedent(mois))} scroll={false} className={BOUTON} aria-label="Mois précédent">
                ‹
              </Link>
              <span className="min-w-36 text-center text-sm font-semibold first-letter:uppercase">{libelleMois(mois)}</span>
              <Link href={lien(moisSuivant(mois))} scroll={false} className={BOUTON} aria-label="Mois suivant">
                ›
              </Link>
            </nav>
          </div>
        }
      />

      <section className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <CarteIndicateur
          libelle={`Charges fixes de ${libelleMois(mois)}`}
          valeur={fmt(salairesMois + totaux.duCeMois)}
          unite={symboleDevise()}
          ton="marque"
          precision={`Salaires ${fmt(salairesMois)} ${symboleCourt()} · autres ${fmt(totaux.duCeMois)} ${symboleCourt()}`}
        />
        <CarteIndicateur libelle="Déjà payé" valeur={fmt(salairesPayes + totaux.payeCeMois)} unite={symboleDevise()} ton="valide" precision="Salaires nets versés et échéances payées" />
        <CarteIndicateur
          libelle="Reste à payer"
          valeur={fmt(salairesRestent + totaux.resteCeMois)}
          unite={symboleDevise()}
          ton={salairesRestent + totaux.resteCeMois > 0 ? "alerte" : "neutre"}
          precision={enRetard.length ? `${fmtEntier(enRetard.length)} échéance${enRetard.length > 1 ? "s" : ""} en retard` : "Aucune échéance en retard"}
        />
        <CarteIndicateur
          libelle="Charges fixes par mois"
          valeur={fmt(salairesMois + totaux.mensuel)}
          unite={`${symboleCourt()} / mois`}
          precision="Salaires et équivalent mensuel des abonnements, factures, loyers, assurances"
        />
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-base font-semibold">Récapitulatif</h2>
        <Tableau>
          <thead>
            <tr>
              <Th>Poste</Th>
              <Th aligne="droite">Par mois</Th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <Td fort>Salaires {salaires.paie ? "(coût employeur de la paie)" : "(salaires de base, paie non préparée)"}</Td>
              <Td aligne="droite" chiffres>
                {fmt(salairesMois)}
              </Td>
            </tr>
            {(Object.keys(GENRES_CHARGE) as GenreCharge[])
              .filter((g) => totaux.parGenre[g] > 0)
              .map((g) => (
                <tr key={g}>
                  <Td>{GENRES_CHARGE_PLURIEL[g]}</Td>
                  <Td aligne="droite" chiffres>
                    {fmt(totaux.parGenre[g])}
                  </Td>
                </tr>
              ))}
            <tr>
              <Td fort>Total</Td>
              <Td aligne="droite" chiffres fort>
                {fmt(salairesMois + totaux.mensuel)}
              </Td>
            </tr>
          </tbody>
        </Tableau>
        <p className="mt-2 text-xs text-[var(--encre-faible)]">Une charge trimestrielle ou annuelle compte pour sa part d&apos;un mois : une assurance de 120 000 F par an pèse 10 000 F par mois.</p>
      </section>

      <section className="mb-6">
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-base font-semibold">Salaires</h2>
          <Link href={`/paie?mois=${mois}`} className="text-sm font-semibold text-marque-600 hover:underline">
            Ouvrir la paie de {libelleMois(mois)} →
          </Link>
        </div>
        {salaires.paie ? (
          <dl className="grid gap-3 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["Paie", salaires.paie.statut === "validee" ? "Validée" : "En préparation"],
              ["Bulletins", fmtEntier(salaires.paie.bulletins)],
              ["Masse brute", `${fmt(salaires.paie.brut)} ${symboleCourt()}`],
              ["Net à payer", `${fmt(salaires.paie.net)} ${symboleCourt()}`],
              ["Charges patronales", `${fmt(salaires.paie.chargesPatronales)} ${symboleCourt()}`],
              ["Salaires versés", `${fmtEntier(salaires.paie.payes)} sur ${fmtEntier(salaires.paie.bulletins)}`],
            ].map(([terme, valeur]) => (
              <div key={terme}>
                <dt className="text-xs text-[var(--encre-faible)]">{terme}</dt>
                <dd className="chiffres font-semibold">{valeur}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] px-4 py-4 text-sm text-[var(--encre-douce)]">
            La paie de {libelleMois(mois)} n&apos;est pas encore préparée. En ordre de grandeur : {fmtEntier(salaires.enPoste)} collaborateur
            {salaires.enPoste > 1 ? "s" : ""} en poste, {fmt(salaires.salairesDeBase)} {symboleCourt()} de salaires de base par mois, avant charges.
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-base font-semibold">Abonnements, factures récurrentes et autres charges fixes</h2>
        {parGenre.length === 0 ? (
          <EtatVide
            titre="Aucune charge fixe déclarée"
            message="Déclarez le loyer, les abonnements (internet, téléphone, logiciels) et les factures récurrentes (électricité, eau) depuis l'écran Charges, bouton « Nouvelle charge fixe »."
          />
        ) : (
          <Tableau>
            <thead>
              <tr>
                <Th>Charge</Th>
                <Th>Fréquence</Th>
                <Th aligne="droite">Montant</Th>
                <Th aligne="droite">Par mois</Th>
                <Th>{libelleMois(mois)}</Th>
              </tr>
            </thead>
            <tbody>
              {parGenre.map((g) => [
                <tr key={`titre-${g.genre}`} className="bg-[var(--surface-creuse)]">
                  <Td fort>{GENRES_CHARGE_PLURIEL[g.genre]}</Td>
                  <Td>{""}</Td>
                  <Td>{""}</Td>
                  <Td aligne="droite" chiffres fort>
                    {fmt(totaux.parGenre[g.genre])}
                  </Td>
                  <Td>{""}</Td>
                </tr>,
                ...g.charges.map((c) => (
                  <tr key={c.id}>
                    <Td>
                      {c.libelle}
                      <span className="block text-xs text-[var(--encre-faible)]">
                        {c.libelleCategorie}
                        {c.fournisseur && ` · ${c.fournisseur}`}
                      </span>
                    </Td>
                    <Td>{PERIODICITES[c.periodicite].libelle}</Td>
                    <Td aligne="droite" chiffres>
                      {fmt(c.montant)}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {fmt(c.equivalentMensuel)}
                    </Td>
                    <Td>
                      <Pastille ton={TON[c.etatMois]}>{LIBELLES_ETAT_ECHEANCE[c.etatMois]}</Pastille>
                      {(c.dateMois || c.depenseMois) && (
                        <span className="chiffres block text-xs text-[var(--encre-faible)]">
                          {c.dateMois ? `échéance le ${DATE.format(new Date(`${c.dateMois}T00:00:00Z`))}` : ""}
                          {c.depenseMois ? ` · ${c.depenseMois}` : ""}
                        </span>
                      )}
                    </Td>
                  </tr>
                )),
              ])}
            </tbody>
          </Tableau>
        )}
      </section>
    </>
  );
}

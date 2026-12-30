import Link from "next/link";

import { EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt, fmtDateIso, fmtEntier, fmtTauxBp } from "@/lib/format";
import { avecSolde, emploiDesSorties, repartir, totalDepenses, type LigneCaisse, type LigneDepense, type MoisSynthese } from "@/modules/comptabilite/fiches-regles";
import { libelleMois } from "@/modules/tresorerie/charges";

const Piece = ({ lien, numero }: { lien: string | null; numero: string }) =>
  lien ? (
    <Link href={lien} className="chiffres block text-xs text-marque-600 hover:underline print:text-inherit">
      {numero}
    </Link>
  ) : (
    <span className="chiffres block text-xs text-[var(--encre-faible)]">{numero}</span>
  );

/** Fiche de dépenses : les colonnes de la feuille de la comptable. */
export function TableauDepenses({ lignes }: { lignes: readonly LigneDepense[] }) {
  if (lignes.length === 0) return <EtatVide titre="Aucune dépense sur cette période" message="Une dépense apparaît ici dès qu'elle est payée : bon de caisse décaissé, dépense réglée, facture fournisseur payée, salaire versé." />;
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>Date</Th>
          <Th>Nature de dépense</Th>
          <Th aligne="droite">Montant</Th>
          <Th>Mode de paiement</Th>
          <Th>Pièce justificative</Th>
          <Th>Bénéficiaire</Th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((l) => (
          <tr key={l.cle} className="break-inside-avoid">
            <Td chiffres>{fmtDateIso(l.date)}</Td>
            <Td>
              <span translate="no">{l.nature}</span>
              {l.montant < 0 && <span className="block text-xs text-danger-600">Annulation ou correction d&apos;un mois précédent</span>}
              <span className="block text-xs text-[var(--encre-faible)]">{l.famille}</span>
            </Td>
            <Td aligne="droite" chiffres fort>
              {fmt(l.montant)}
            </Td>
            <Td>{l.mode}</Td>
            <Td>
              {l.piece && <span translate="no">{l.piece}</span>}
              <Piece lien={l.lien} numero={l.numero} />
              {l.preuve === true && <Pastille ton="valide">Jointe</Pastille>}
              {l.preuve === false && <Pastille ton="alerte">À fournir</Pastille>}
            </Td>
            <Td>
              <span translate="no">{l.beneficiaire || "—"}</span>
            </Td>
          </tr>
        ))}
        <tr className="bg-[var(--surface-creuse)]">
          <Td>{""}</Td>
          <Td fort>Total des dépenses</Td>
          <Td aligne="droite" chiffres fort>
            {fmt(totalDepenses(lignes))}
          </Td>
          <Td>{""}</Td>
          <Td>{""}</Td>
          <Td>{""}</Td>
        </tr>
      </tbody>
    </Tableau>
  );
}

/** Fiche de caisse : entrées, sorties, solde qui court, et qui a reçu l'argent. */
export function TableauCaisse({ ouverture, lignes, du, plusieurs }: { ouverture: number; lignes: readonly LigneCaisse[]; du: string; plusieurs: boolean }) {
  const soldees = avecSolde(ouverture, lignes);
  const entrees = lignes.reduce((s, l) => s + l.entree, 0);
  const sorties = lignes.reduce((s, l) => s + l.sortie, 0);
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>Date</Th>
          <Th>Désignation</Th>
          <Th aligne="droite">Entrée</Th>
          <Th aligne="droite">Sortie</Th>
          <Th aligne="droite">Solde</Th>
          <Th>Bénéficiaire</Th>
          <Th>Signature</Th>
        </tr>
      </thead>
      <tbody>
        <tr className="bg-[var(--surface-creuse)]">
          <Td chiffres>{fmtDateIso(du)}</Td>
          <Td fort>Solde à l&apos;ouverture</Td>
          <Td>{""}</Td>
          <Td>{""}</Td>
          <Td aligne="droite" chiffres fort>
            {fmt(ouverture)}
          </Td>
          <Td>{""}</Td>
          <Td>{""}</Td>
        </tr>
        {soldees.map((l) => (
          <tr key={l.cle} className="break-inside-avoid">
            <Td chiffres>{fmtDateIso(l.date)}</Td>
            <Td>
              <span translate="no">{l.designation}</span>
              <Piece lien={l.lien} numero={plusieurs ? `${l.numero} · ${l.caisse}` : l.numero} />
            </Td>
            <Td aligne="droite" chiffres>
              {l.entree ? <span className="text-valide-600">{fmt(l.entree)}</span> : ""}
            </Td>
            <Td aligne="droite" chiffres>
              {l.sortie ? <span className="text-danger-600">{fmt(l.sortie)}</span> : ""}
            </Td>
            <Td aligne="droite" chiffres fort>
              {fmt(l.solde)}
            </Td>
            <Td>
              <span translate="no">{l.beneficiaire || "—"}</span>
            </Td>
            <Td>{l.signe ? <Pastille ton="valide">Signé</Pastille> : ""}</Td>
          </tr>
        ))}
        <tr className="bg-[var(--surface-creuse)]">
          <Td>{""}</Td>
          <Td fort>Totaux et solde final</Td>
          <Td aligne="droite" chiffres fort>
            {fmt(entrees)}
          </Td>
          <Td aligne="droite" chiffres fort>
            {fmt(sorties)}
          </Td>
          <Td aligne="droite" chiffres fort>
            {fmt(ouverture + entrees - sorties)}
          </Td>
          <Td>{""}</Td>
          <Td>{""}</Td>
        </tr>
      </tbody>
    </Tableau>
  );
}

/** Le tableau récapitulatif : un mois par ligne, les totaux de l'année en pied. */
export function TableauSynthese({ mois, lien }: { mois: readonly MoisSynthese[]; lien: (mois: string) => string }) {
  const somme = (cle: "depenses" | "entrees" | "sorties") => mois.reduce((s, m) => s + m[cle], 0);
  const montant = (v: number) => (v ? fmt(v) : "—");
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>Mois</Th>
          <Th aligne="droite">Dépenses</Th>
          <Th aligne="droite">Entrées en caisse</Th>
          <Th aligne="droite">Sorties de caisse</Th>
          <Th aligne="droite">Solde de caisse</Th>
        </tr>
      </thead>
      <tbody>
        {mois.map((m) => (
          <tr key={m.mois}>
            <Td>
              <Link href={lien(m.mois)} className="block font-medium first-letter:uppercase hover:underline">
                {libelleMois(m.mois)}
              </Link>
            </Td>
            <Td aligne="droite" chiffres fort>
              {montant(m.depenses)}
            </Td>
            <Td aligne="droite" chiffres>
              {montant(m.entrees)}
            </Td>
            <Td aligne="droite" chiffres>
              {montant(m.sorties)}
            </Td>
            <Td aligne="droite" chiffres fort>
              {fmt(m.solde)}
            </Td>
          </tr>
        ))}
        <tr className="bg-[var(--surface-creuse)]">
          <Td fort>Total</Td>
          <Td aligne="droite" chiffres fort>
            {fmt(somme("depenses"))}
          </Td>
          <Td aligne="droite" chiffres fort>
            {fmt(somme("entrees"))}
          </Td>
          <Td aligne="droite" chiffres fort>
            {fmt(somme("sorties"))}
          </Td>
          <Td aligne="droite" chiffres fort>
            {fmt(mois.at(-1)?.solde ?? 0)}
          </Td>
        </tr>
      </tbody>
    </Tableau>
  );
}

/** Les dépenses par mode de paiement ou par nature, avec leur part du total. */
export function TableauRepartition({ titre, lignes, par }: { titre: string; lignes: readonly LigneDepense[]; par: "mode" | "famille" }) {
  const parts = repartir(lignes, par);
  return (
    <section className="min-w-0 break-inside-avoid">
      <h2 className="mb-2 text-base font-semibold">{titre}</h2>
      <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
        {parts.length === 0 && <li className="px-4 py-3 text-sm text-[var(--encre-douce)]">Aucune dépense</li>}
        {parts.map((p) => (
          <li key={p.libelle} className="flex items-baseline gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1">
              {p.libelle}
              <span className="ml-1.5 text-xs text-[var(--encre-faible)]">× {fmtEntier(p.nombre)}</span>
            </span>
            <span className="chiffres text-xs text-[var(--encre-faible)]">{fmtTauxBp(p.part)}</span>
            <span className="chiffres w-28 text-right font-semibold">{fmt(p.montant)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Pourquoi les sorties de caisse et les dépenses ne sont pas le même chiffre. */
export function EmploiSorties({ lignes }: { lignes: readonly LigneCaisse[] }) {
  const e = emploiDesSorties(lignes);
  return (
    <section className="min-w-0 break-inside-avoid">
      <h2 className="mb-2 text-base font-semibold">Ce que la caisse a payé</h2>
      <dl className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)] text-sm">
        <div className="flex justify-between gap-3 px-4 py-2.5">
          <dt>Dépenses en espèces</dt>
          <dd className="chiffres font-semibold">{fmt(e.depenses)}</dd>
        </div>
        <div className="flex justify-between gap-3 px-4 py-2.5">
          <dt>Avances, versements en banque, autres sorties</dt>
          <dd className="chiffres font-semibold">{fmt(e.autres)}</dd>
        </div>
      </dl>
    </section>
  );
}

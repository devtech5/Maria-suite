import type { ReactNode } from "react";

import { PapierEnTete, PiedDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { fmt, fmtTauxBp } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import { montantEnLettres } from "@/lib/lettres";
import { chargesPatronalesDe, finDeMois, libelleMois, libelleParts, lignesDuBulletin, taxesEmployeurDe } from "@/modules/paie/calcul";
import type { bulletinDetail, complementsBulletin } from "@/modules/paie/requetes";
import { CIVILITES, PAIEMENTS_SALAIRE } from "@/modules/personnes/calcul";
import { GrilleVisas, ZoneVisa } from "@/components/signatures/grille-visas";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import { symboleDevise } from "@/lib/reglages";

type Detail = NonNullable<Awaited<ReturnType<typeof bulletinDetail>>>;
type Complements = Awaited<ReturnType<typeof complementsBulletin>>;

/** Durée légale mensuelle : 40 h × 52 semaines ÷ 12. */
const HEURES_MOIS = 173.33;
const JOURS_MOIS = 30;

const CATEGORIES: Record<string, string> = {
  cadre_superieur: "Cadre supérieur",
  cadre_moyen: "Cadre",
  maitrise: "Agent de maîtrise",
  employe: "Employé",
};
const CONTRATS: Record<string, string> = { cdi: "CDI", cdd: "CDD", stage: "Stage", essai: "Essai" };

const dateFr = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const nombreFr = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const joursFr = (centiemes: number | null) => (centiemes === null ? "—" : `${nombreFr(centiemes / 100)} jour${Math.abs(centiemes) > 100 ? "s" : ""}`);
const PointilleVide = "……………………";

/** Durée d'un CDD entre deux dates, en mois ronds quand elle tombe juste. */
/** Le net en lettres, en minuscule dans la phrase d'arrêté. */
const enLettres = (net: number) => {
  const texte = montantEnLettres(net);
  return texte.charAt(0).toLowerCase() + texte.slice(1);
};

function dureeContrat(debut: string, fin: string | null): string | null {
  if (!fin) return null;
  const d = new Date(`${debut}T00:00:00Z`);
  const f = new Date(`${fin}T00:00:00Z`);
  f.setUTCDate(f.getUTCDate() + 1);
  const mois = (f.getUTCFullYear() - d.getUTCFullYear()) * 12 + (f.getUTCMonth() - d.getUTCMonth());
  return f.getUTCDate() === d.getUTCDate() && mois > 0 ? `${mois} mois` : null;
}

/**
 * Siège social : la mention « Siège social : … » des mentions de pied de page
 * quand l'entreprise l'y porte (le siège n'est pas toujours le bureau), sinon
 * l'adresse.
 */
function siegeSocial(i: IdentiteEntreprise): string | null {
  const mention = i.piedDePage?.match(/si[èe]ge social\s*:\s*([^·,\n]+)/i)?.[1]?.trim();
  return mention || [i.adresse, i.ville].filter(Boolean).join(", ") || null;
}

interface Ligne {
  rubrique: ReactNode;
  base?: number | null;
  tauxSal?: string | null;
  gain?: number | null;
  retenue?: number | null;
  tauxPat?: string | null;
  patronal?: number | null;
  /** Sous-total : en gras, sur fond grisé, hors des totaux. */
  sousTotal?: boolean;
}

/**
 * Le bulletin de paie sur une feuille A4, tel qu'il s'imprime : ce qu'on voit
 * dans l'application est exactement ce qui sort de l'imprimante. Mise en page
 * du bulletin de référence de MARIA GROUP : employeur et salarié côte à côte,
 * rubriques avec parts salariale et patronale, cumuls et congés, net en
 * chiffres et en lettres, signatures.
 */
export function BulletinDocument({ detail, identite, complements, visas = [] }: { detail: Detail; identite: IdentiteEntreprise; complements: Complements; visas?: CaseImprimee[] }) {
  const { bulletin: b, periode } = detail;
  const bareme = periode.baremeApplique!;
  const { salarie: s, cumuls, conges } = complements;
  const couleur = identite.couleur;

  // Jours et heures payés : le mois conventionnel (30 jours, 173,33 h) au prorata des jours dus.
  const nonPayes = b.joursHorsContrat + b.joursSansSolde + b.joursAbsenceSaisis;
  const part = b.joursMois > 0 ? (b.joursMois - nonPayes) / b.joursMois : 1;
  const joursPayes = Math.round(JOURS_MOIS * part * 100) / 100;
  const heuresPayees = Math.round(HEURES_MOIS * part * 100) / 100;

  const assietteCnps = Math.min(b.brut, bareme.cnpsPlafondMensuel);
  const assiettePrestations = bareme.plafondPrestationsMensuel !== undefined ? Math.min(b.brut, bareme.plafondPrestationsMensuel) : b.brut;
  const taxe = (bp: number | undefined) => (bp ? fmtTauxBp(bp) : null);

  const libres = lignesDuBulletin(b);
  const lignes: Ligne[] = [
    { rubrique: `Salaire de base (${nombreFr(HEURES_MOIS)} h)`, gain: b.salaireBase },
    ...(b.retenueAbsence ? [{ rubrique: `Absences et jours non payés (${nombreFr(nonPayes / 100)} j)`, retenue: b.retenueAbsence }] : []),
    ...libres.filter((l) => l.nature === "imposable").map((l) => ({ rubrique: l.libelle, gain: l.montant })),
    ...(b.rappel ? [{ rubrique: b.rappelLibelle ?? "Rappel de salaire", gain: b.rappel > 0 ? b.rappel : null, retenue: b.rappel < 0 ? -b.rappel : null }] : []),
    { rubrique: "Total brut imposable", gain: b.brut, sousTotal: true },
    ...libres.filter((l) => l.nature === "non_imposable").map((l) => ({ rubrique: `${l.libelle} (non imposable)`, gain: l.montant })),
    { rubrique: "TOTAL BRUT", gain: b.brut + b.indemnitesNonImposables, sousTotal: true },
    {
      rubrique: "CNPS - Retraite",
      base: assietteCnps,
      tauxSal: fmtTauxBp(bareme.cnpsRetraiteSalarieBp),
      retenue: b.cnpsSalarie,
      tauxPat: fmtTauxBp(bareme.cnpsRetraitePatronalBp),
      patronal: b.cnpsPatronal,
    },
    { rubrique: "CNPS - Prest. familiales et maternité", base: assiettePrestations, tauxPat: fmtTauxBp(bareme.prestationsFamilialesBp), patronal: b.prestationsFamiliales },
    { rubrique: "CNPS - Accidents du travail", base: assiettePrestations, tauxPat: fmtTauxBp(bareme.accidentTravailBp), patronal: b.accidentTravail },
    ...(b.cmuSalarie || b.cmuPatronal
      ? [{ rubrique: "CMU (Couverture maladie universelle)", tauxSal: "Forfait", retenue: b.cmuSalarie, tauxPat: "Forfait", patronal: b.cmuPatronal }]
      : []),
    {
      rubrique: b.impotBrut ? `ITS (impôt brut ${fmt(b.impotBrut)} - RICF ${fmt(b.ricf)})` : "Impôt sur salaire (ITS)",
      base: b.baseImposable,
      tauxSal: "Barème",
      retenue: b.impot,
    },
    ...(b.contributionEmployeur ? [{ rubrique: "Contribution employeur (personnel local)", base: b.brut, tauxPat: taxe(bareme.contributionEmployeurBp), patronal: b.contributionEmployeur }] : []),
    ...(b.taxeApprentissage ? [{ rubrique: "Taxe d'apprentissage", base: b.brut, tauxPat: taxe(bareme.taxeApprentissageBp), patronal: b.taxeApprentissage }] : []),
    ...(b.formationContinue ? [{ rubrique: "Taxe formation prof. continue (FPC)", base: b.brut, tauxPat: taxe(bareme.formationContinueBp), patronal: b.formationContinue }] : []),
    ...libres.filter((l) => l.nature === "retenue").map((l) => ({ rubrique: l.libelle, retenue: l.montant })),
  ];
  const somme = (f: (l: Ligne) => number | null | undefined) => lignes.filter((l) => !l.sousTotal).reduce((t, l) => t + (f(l) ?? 0), 0);
  const totalGains = somme((l) => l.gain);
  const totalRetenues = somme((l) => l.retenue);
  const totalPatronal = chargesPatronalesDe(b) + taxesEmployeurDe(b);

  const civilite = s?.civilite && s.civilite in CIVILITES ? `${s.civilite === "M" ? "Monsieur" : s.civilite === "Mme" ? "Madame" : "Mademoiselle"} ` : "";
  const contrat = s ? [CONTRATS[s.contrat] ?? s.contrat, s.contrat === "cdd" ? dureeContrat(s.debut, s.fin) : null].filter(Boolean).join(" de ") : null;
  const modePaiement = s?.paiementSalaire ? (PAIEMENTS_SALAIRE[s.paiementSalaire as keyof typeof PAIEMENTS_SALAIRE] ?? s.paiementSalaire) : null;
  const dateFin = finDeMois(periode.mois);
  const datePaiement = b.payeLe ? String(b.payeLe).slice(0, 10) : dateFin;

  const employeur: [string, ReactNode][] = [
    ["Raison sociale", identite.nom],
    ["RCCM", identite.rccm ?? PointilleVide],
    ["N° compte contribuable", identite.identifiantFiscal ?? PointilleVide],
    ["N° employeur CNPS", identite.numeroEmployeurSocial ?? PointilleVide],
    ["Siège social", siegeSocial(identite) ?? PointilleVide],
    ["Établissement", identite.ville ?? identite.adresse ?? PointilleVide],
    ["Période de paie", `Du ${dateFr(`${periode.mois}-01`)} au ${dateFr(dateFin)}`],
    ["Date de paiement", dateFr(datePaiement)],
    ["Mode de paiement", modePaiement ?? PointilleVide],
    ["Jours / heures payés", `${nombreFr(joursPayes)} jours / ${nombreFr(heuresPayees)} h`],
  ];
  const salarieLignes: [string, ReactNode][] = [
    ["Nom et prénoms", `${civilite}${b.nom}`],
    ["Matricule", b.matricule],
    ["N° CNPS", b.numeroCnps ?? PointilleVide],
    ["N° CNI", complements.cni ?? PointilleVide],
    ["Date de naissance", dateFr(s?.dateNaissance) ?? PointilleVide],
    ["Adresse", s?.adresse ?? PointilleVide],
    ["Emploi", b.poste],
    ["Catégorie", complements.categorie ? (CATEGORIES[complements.categorie] ?? complements.categorie) : PointilleVide],
    ["Contrat / Date d'entrée", s ? `${contrat} / ${dateFr(s.debut)}` : PointilleVide],
    ["Situation fiscale", libelleParts(b.partsFiscales)],
  ];

  const cases: [string, string][] = [
    ["Cumul brut imposable", fmt(cumuls.brut)],
    ["Cumul ITS", fmt(cumuls.impot)],
    ["Cumul CNPS salarié", fmt(cumuls.cnps)],
    ["Coût total employeur", fmt(b.coutTotal)],
    ["Congés acquis (période)", joursFr(conges.acquisPeriode)],
    ["Congés acquis (cumul)", joursFr(conges.acquisCumul)],
    ["Congés pris", conges.pris ? joursFr(conges.pris) : "0"],
    ["Solde de congés", joursFr(conges.solde)],
  ];

  const th = "px-[1.5mm] py-[0.9mm] text-left font-semibold";
  // Beaucoup de lignes libres : les rangées se resserrent pour tenir sur une page.
  const td = `border border-black/25 px-[1.5mm] ${libres.length > 3 ? "py-[0.2mm]" : "py-[0.45mm]"}`;
  const nombre = (n: number | null | undefined) => (n === null || n === undefined ? "" : fmt(n));

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <div className="mt-[2mm] text-center text-black">
        <p className="text-[14pt] font-bold uppercase leading-tight tracking-wide" style={{ color: couleur }}>
          Bulletin de paie
        </p>
        <p className="text-[10.5pt] font-semibold leading-tight">Période : {libelleMois(periode.mois).replace(/^./, (c) => c.toUpperCase())}</p>
        <p className="chiffres text-[8pt] text-black/60">N° {b.numero}</p>
      </div>

      {b.annuleLe && (
        <p className="mt-[3mm] border-2 border-red-700 px-[3mm] py-[1.5mm] text-center text-[9pt] font-bold uppercase text-red-700">
          Bulletin annulé — {b.motifAnnulation}
        </p>
      )}

      {/* Employeur et salarié, côte à côte. */}
      <table className="mt-[3mm] w-full border-collapse text-[7.5pt] leading-tight">
        <thead>
          <tr className="text-[8pt] uppercase tracking-wide text-white" style={{ background: couleur }}>
            <th colSpan={2} className={th}>
              Employeur
            </th>
            <th colSpan={2} className={th}>
              Salarié
            </th>
          </tr>
        </thead>
        <tbody>
          {employeur.map(([libelle, valeur], i) => (
            <tr key={libelle}>
              <td className={`${td} w-[21%] bg-black/[0.06] font-semibold`}>{libelle}</td>
              <td className={`${td} w-[27%]`}>{valeur}</td>
              <td className={`${td} w-[21%] bg-black/[0.06] font-semibold`}>{salarieLignes[i][0]}</td>
              <td className={`${td} w-[31%]`}>{salarieLignes[i][1]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Rubriques. */}
      <table className="mt-[3mm] w-full border-collapse text-[7.5pt] leading-tight">
        <thead>
          <tr className="text-white" style={{ background: couleur }}>
            <th className={`${th} w-[37%]`}>Rubrique</th>
            <th className={`${th} text-right`}>Base</th>
            <th className={`${th} text-center`}>Taux sal.</th>
            <th className={`${th} text-right`}>Gains</th>
            <th className={`${th} text-right`}>Retenues</th>
            <th className={`${th} text-center`}>Taux pat.</th>
            <th className={`${th} text-right`}>Part patronale</th>
          </tr>
        </thead>
        <tbody className="chiffres">
          {lignes.map((l, i) => (
            <tr key={i} className={l.sousTotal ? "bg-black/[0.08] font-bold" : undefined}>
              <td className={`${td} font-sans`}>{l.rubrique}</td>
              <td className={`${td} text-right`}>{nombre(l.base)}</td>
              <td className={`${td} text-center`}>{l.tauxSal ?? ""}</td>
              <td className={`${td} text-right`}>{nombre(l.gain)}</td>
              <td className={`${td} text-right`}>{nombre(l.retenue)}</td>
              <td className={`${td} text-center`}>{l.tauxPat ?? ""}</td>
              <td className={`${td} text-right`}>{nombre(l.patronal)}</td>
            </tr>
          ))}
          <tr className="bg-black/[0.08] font-bold">
            <td className={`${td} font-sans`}>TOTAUX</td>
            <td className={td} />
            <td className={td} />
            <td className={`${td} text-right`}>{fmt(totalGains)}</td>
            <td className={`${td} text-right`}>{fmt(totalRetenues)}</td>
            <td className={td} />
            <td className={`${td} text-right`}>{fmt(totalPatronal)}</td>
          </tr>
        </tbody>
      </table>

      {/* Cumuls de l'année et congés, sur une seule bande. */}
      <table className="mt-[3mm] w-full table-fixed border-collapse text-center text-[6.5pt] leading-tight">
        <tbody className="chiffres">
          <tr className="bg-black/[0.06] font-semibold">
            {cases.map(([titre]) => (
              <td key={titre} className={`${td} font-sans`}>
                {titre}
              </td>
            ))}
          </tr>
          <tr className="text-[7.5pt]">
            {cases.map(([titre, valeur]) => (
              <td key={titre} className={td}>
                {valeur}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      {/* Net à payer. */}
      <div className="mt-[3mm] flex items-stretch text-white" style={{ background: couleur }}>
        <p className="flex-1 px-[3mm] py-[1mm] text-[10.5pt] font-bold uppercase">Net à payer</p>
        <p className="chiffres border-l-2 border-white px-[3mm] py-[1mm] text-[11.5pt] font-bold">{fmt(b.net)} {symboleDevise()}</p>
      </div>
      <p className="mt-[1mm] text-[8pt]">
        Arrêté le présent bulletin à la somme nette de : <span className="font-semibold italic">{enLettres(b.net)}.</span>
      </p>
      <p className="text-[6.5pt] text-black/60">
        {b.payeLe ? `Payé le ${dateFr(String(b.payeLe).slice(0, 10))}. ` : ""}Dans votre intérêt et pour vous aider à faire valoir vos droits, conservez ce bulletin sans limitation de durée.
      </p>

      {/* Signatures. */}
      <div className="mt-[3mm] grid grid-cols-2 gap-[10mm] text-center text-[9pt] leading-snug">
        <div>
          <p className="font-bold underline">L&apos;Employeur</p>
          <p>{identite.nom}</p>
          <div className="mx-auto mt-[1mm] flex h-[14mm] w-[70mm]" aria-label="Signature et cachet de l'employeur">
            <ZoneVisa c={visas.find((x) => x.place === "employeur")} className="flex-1" />
          </div>
        </div>
        <div>
          <p className="font-bold underline">Le Salarié</p>
          <p>Pour acquit</p>
          <div className="mx-auto mt-[1mm] flex h-[14mm] w-[70mm]" aria-label="Signature du salarié">
            <ZoneVisa c={visas.find((x) => x.place === "salarie")} className="flex-1" />
          </div>
          <p className="font-semibold">
            {civilite}
            {b.nom}
          </p>
        </div>
      </div>
      <GrilleVisas cases={visas.filter((x) => x.place !== "employeur" && x.place !== "salarie")} hauteur="22mm" className="mt-[2mm]" />
    </FeuilleA4>
  );
}

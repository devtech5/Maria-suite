import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { estCompteDeBilan } from "@/lib/comptabilite/etats";
import { fmt } from "@/lib/format";
import { jourIso, type DefinitionRapport } from "@/lib/rapports/types";
import { symboleCourt } from "@/lib/reglages";
import type { StatutTva } from "@/modules/fiscalite/calcul";
import { calendrierTva } from "@/modules/fiscalite/creation";
import { echeanceDeclarations, libelleMois } from "@/modules/paie/calcul";
import { listerPeriodes } from "@/modules/paie/requetes";
import { FAMILLES_CHARGE, familleDuCompte } from "@/modules/tresorerie/charges";

import { immobilisationsDe } from "./amortissements";
import { CATEGORIES_IMMOBILISATION } from "./amortissements-regles";
import { chantiersRentabilite } from "./chantiers";
import { LIBELLE_ETAT_CHANTIER } from "./chantiers-regles";
import { caissesEspeces, depensesDeLaPeriode, operationsDeCaisse } from "./fiches";
import { avecSolde } from "./fiches-regles";
import { soldesAuJour } from "./requetes";

const LIBELLE_TVA: Record<StatutTva, string> = {
  en_cours: "Mois en cours",
  a_declarer: "À déclarer",
  en_retard: "Non déclarée, en retard",
  a_payer: "À payer",
  payee: "Payée",
  credit: "Crédit reporté",
  neant: "Néant",
};

export const RAPPORTS_COMPTABILITE: DefinitionRapport[] = [
  {
    cle: "fiche-de-depenses",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Fiche de dépenses",
    description: "Chaque dépense payée : date, nature, montant, mode de paiement, pièce justificative et bénéficiaire.",
    droit: "comptabilite.ecriture.consulter",
    periode: "intervalle",
    async executer(organizationId, { du, au }) {
      const lignes = await depensesDeLaPeriode(organizationId, du, au);
      return {
        colonnes: [
          { cle: "date", libelle: "Date", type: "date" },
          { cle: "nature", libelle: "Nature de dépense", type: "texte" },
          { cle: "famille", libelle: "Famille", type: "texte" },
          { cle: "montant", libelle: "Montant", type: "montant" },
          { cle: "mode", libelle: "Mode de paiement", type: "texte" },
          { cle: "piece", libelle: "Pièce justificative", type: "texte" },
          { cle: "numero", libelle: "N°", type: "texte" },
          { cle: "beneficiaire", libelle: "Bénéficiaire", type: "texte" },
        ],
        lignes: lignes.map((l) => ({ date: l.date, nature: l.nature, famille: l.famille, montant: l.montant, mode: l.mode, piece: l.piece, numero: l.numero, beneficiaire: l.beneficiaire })),
        note: "Ce qui a été payé, à la date du paiement. Une avance compte quand elle est justifiée ; les virements internes n'y sont pas.",
      };
    },
  },
  {
    cle: "fiche-de-caisse",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Fiche de caisse",
    description: "Chaque entrée et sortie d'espèces, avec le solde après elle et le bénéficiaire.",
    droit: "comptabilite.ecriture.consulter",
    periode: "intervalle",
    async executer(organizationId, { du, au }) {
      const { ouverture, lignes } = await operationsDeCaisse(organizationId, await caissesEspeces(organizationId), du, au);
      return {
        colonnes: [
          { cle: "date", libelle: "Date", type: "date" },
          { cle: "designation", libelle: "Désignation", type: "texte" },
          { cle: "caisse", libelle: "Caisse", type: "texte" },
          { cle: "numero", libelle: "N°", type: "texte" },
          { cle: "entree", libelle: "Entrée", type: "montant" },
          { cle: "sortie", libelle: "Sortie", type: "montant" },
          { cle: "solde", libelle: "Solde", type: "montant", total: false },
          { cle: "beneficiaire", libelle: "Bénéficiaire", type: "texte" },
        ],
        lignes: avecSolde(ouverture, lignes).map((l) => ({
          date: l.date,
          designation: l.designation,
          caisse: l.caisse,
          numero: l.numero,
          entree: l.entree || null,
          sortie: l.sortie || null,
          solde: l.solde,
          beneficiaire: l.beneficiaire,
        })),
        note: `Toutes les caisses en espèces. Solde à l'ouverture : ${fmt(ouverture)} ${symboleCourt()}.`,
      };
    },
  },
  {
    cle: "balance-ouverture",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "À-nouveaux (balance d'ouverture)",
    description: "Solde de chaque compte de bilan au premier jour de l'exercice : ce que l'exercice précédent lui transmet.",
    droit: "comptabilite.ecriture.consulter",
    periode: "situation",
    async executer(organizationId, { au }) {
      const exercice = au.slice(0, 4);
      const veille = `${Number(exercice) - 1}-12-31`;
      const soldes = await soldesAuJour(organizationId, veille);
      const lignes: Record<string, string | number | null>[] = [];
      for (const s of soldes) {
        const solde = s.debit - s.credit;
        if (!estCompteDeBilan(s.compte) || solde === 0) continue;
        lignes.push({ compte: s.compte, libelle: s.libelle, debit: solde > 0 ? solde : null, credit: solde < 0 ? -solde : null });
      }
      // Un exercice précédent non clôturé laisse son résultat en classes 6 à 8.
      const enInstance = -soldes.filter((s) => /^[678]/.test(s.compte)).reduce((t, s) => t + s.debit - s.credit, 0);
      if (enInstance !== 0) {
        lignes.push({ compte: "13", libelle: "Résultat d'un exercice non clôturé", debit: enInstance < 0 ? -enInstance : null, credit: enInstance > 0 ? enInstance : null });
      }
      return {
        colonnes: [
          { cle: "compte", libelle: "Compte", type: "texte" },
          { cle: "libelle", libelle: "Intitulé", type: "texte" },
          { cle: "debit", libelle: "Débit", type: "montant" },
          { cle: "credit", libelle: "Crédit", type: "montant" },
        ],
        lignes,
        note:
          `Situation au ${veille.split("-").reverse().join("/")}, report de l'exercice ${Number(exercice) - 1} sur ${exercice}. ` +
          "Les à-nouveaux ne sont pas recopiés en écritures : ils se lisent dans les soldes cumulés, qui ne peuvent donc pas diverger. " +
          (enInstance !== 0 ? "L'exercice précédent n'est pas clôturé : son résultat figure sur une ligne à part, à porter en 13 par la clôture." : ""),
      };
    },
  },
  {
    cle: "balance-generale",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Balance générale",
    description: "Mouvements et solde de chaque compte du plan SYSCOHADA sur la période.",
    droit: "comptabilite.ecriture.consulter",
    periode: "intervalle",
    async executer(organizationId, { du, au }) {
      const lignes = await db.execute<{ compte: string; libelle: string; debit: string; credit: string }>(sql`
        select l.compte, min(l.libelle_compte) as libelle, sum(l.debit) as debit, sum(l.credit) as credit
        from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
        where l.organization_id = ${organizationId} and e.origine <> 'cloture'
          and e.date_ecriture between ${du}::date and ${au}::date
        group by l.compte order by l.compte
      `);
      return {
        colonnes: [
          { cle: "compte", libelle: "Compte", type: "texte" },
          { cle: "libelle", libelle: "Intitulé", type: "texte" },
          { cle: "debit", libelle: "Débit", type: "montant" },
          { cle: "credit", libelle: "Crédit", type: "montant" },
          { cle: "solde_debiteur", libelle: "Solde débiteur", type: "montant" },
          { cle: "solde_crediteur", libelle: "Solde créditeur", type: "montant" },
        ],
        lignes: lignes.map((l) => {
          const solde = Number(l.debit) - Number(l.credit);
          return {
            compte: l.compte,
            libelle: l.libelle,
            debit: Number(l.debit),
            credit: Number(l.credit),
            solde_debiteur: solde > 0 ? solde : null,
            solde_crediteur: solde < 0 ? -solde : null,
          };
        }),
        note: "Une balance juste a le même total au débit et au crédit. L'écriture de clôture est exclue.",
      };
    },
  },
  {
    cle: "journal-general",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Journal général",
    description: "Toutes les écritures de la période, ligne par ligne, avec leur pièce d'origine.",
    droit: "comptabilite.ecriture.consulter",
    periode: "intervalle",
    async executer(organizationId, { du, au }) {
      const lignes = await db.execute<{
        date: string | Date;
        journal: string;
        numero: string;
        piece: string;
        libelle: string;
        compte: string;
        auxiliaire: string | null;
        debit: string;
        credit: string;
      }>(sql`
        select e.date_ecriture as date, e.journal, e.numero, e.piece_numero as piece, e.libelle, l.compte, l.auxiliaire, l.debit, l.credit
        from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
        where l.organization_id = ${organizationId} and e.date_ecriture between ${du}::date and ${au}::date
        order by e.date_ecriture, e.journal, e.numero, l.ordre
        limit 20000
      `);
      return {
        colonnes: [
          { cle: "date", libelle: "Date", type: "date" },
          { cle: "journal", libelle: "Jnl", type: "texte" },
          { cle: "numero", libelle: "Écriture", type: "texte" },
          { cle: "piece", libelle: "Pièce", type: "texte" },
          { cle: "libelle", libelle: "Libellé", type: "texte" },
          { cle: "compte", libelle: "Compte", type: "texte" },
          { cle: "auxiliaire", libelle: "Auxiliaire", type: "texte" },
          { cle: "debit", libelle: "Débit", type: "montant" },
          { cle: "credit", libelle: "Crédit", type: "montant" },
        ],
        lignes: lignes.map((l) => ({
          ...l,
          date: jourIso(l.date),
          debit: Number(l.debit) || null,
          credit: Number(l.credit) || null,
        })),
      };
    },
  },
  {
    cle: "rentabilite-par-chantier",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Rentabilité et marchés par chantier",
    description: "Pour chaque chantier : marché, budget, travaux exécutés, coût réel, marge, encaissé et reste à encaisser.",
    droit: "comptabilite.ecriture.consulter",
    periode: "situation",
    async executer(organizationId, { au }) {
      const chantiers = await chantiersRentabilite(organizationId, { au });
      return {
        colonnes: [
          { cle: "code", libelle: "Code", type: "texte" },
          { cle: "nom", libelle: "Chantier", type: "texte" },
          { cle: "marche", libelle: "Marché HT", type: "montant" },
          { cle: "budget", libelle: "Coût prévu", type: "montant" },
          { cle: "execute", libelle: "Travaux exécutés HT", type: "montant" },
          { cle: "cout", libelle: "Coût réel HT", type: "montant" },
          { cle: "marge", libelle: "Marge réelle", type: "montant" },
          { cle: "taux", libelle: "Taux", type: "taux_bp" },
          { cle: "nonFacture", libelle: "Non facturé HT", type: "montant" },
          { cle: "retenue", libelle: "Retenue de garantie", type: "montant" },
          { cle: "encaisse", libelle: "Encaissé", type: "montant" },
          { cle: "reste", libelle: "Reste à encaisser TTC", type: "montant" },
          { cle: "etat", libelle: "État", type: "texte" },
        ],
        lignes: chantiers.map(({ code, nom, rentabilite: r }) => ({
          code,
          nom,
          marche: r.marche.marcheHt,
          budget: r.budget,
          execute: r.chiffreReconnu,
          cout: r.coutReel,
          marge: r.margeReelle,
          taux: r.margeReelleBp,
          nonFacture: r.marche.nonFacture,
          retenue: r.marche.retenueGarantie,
          encaisse: r.marche.encaisse,
          reste: r.marche.resteAEncaisser,
          etat: LIBELLE_ETAT_CHANTIER[r.etat],
        })),
        note: "La marge compare les travaux exécutés à tous les coûts du chantier, hors taxes : dépenses, pointages, prestations et pièces imputées.",
      };
    },
  },
  {
    cle: "recettes-et-depenses",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Recettes et dépenses",
    description: "Produits et charges enregistrés sur la période, regroupés par nature, et le résultat qui en ressort.",
    droit: "comptabilite.ecriture.consulter",
    periode: "intervalle",
    async executer(organizationId, { du, au }) {
      const soldes = await db.execute<{ compte: string; libelle: string; solde: string }>(sql`
        select l.compte, min(l.libelle_compte) as libelle, sum(l.credit) - sum(l.debit) as solde
        from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
        where l.organization_id = ${organizationId} and l.compte ~ '^[678]' and e.origine <> 'cloture'
          and e.date_ecriture between ${du}::date and ${au}::date
        group by l.compte order by l.compte
      `);
      const recettes: { nature: string; recettes: number; depenses: null }[] = [];
      const depenses = new Map<string, number>();
      for (const s of soldes) {
        const solde = Number(s.solde);
        if (solde === 0) continue;
        // Classe 8 du SYSCOHADA : pairs les produits (82, 84…), impairs les charges (81, 83, 89…).
        const produit = s.compte.startsWith("7") || (s.compte.startsWith("8") && Number(s.compte[1]) % 2 === 0);
        if (produit) recettes.push({ nature: s.libelle, recettes: solde, depenses: null });
        else {
          const famille = familleDuCompte(s.compte);
          const nature = famille ? FAMILLES_CHARGE[famille].libelle : s.libelle;
          depenses.set(nature, (depenses.get(nature) ?? 0) - solde);
        }
      }
      const totalRecettes = recettes.reduce((t, r) => t + r.recettes, 0);
      const totalDepenses = [...depenses.values()].reduce((t, v) => t + v, 0);
      const resultat = totalRecettes - totalDepenses;
      return {
        colonnes: [
          { cle: "nature", libelle: "Nature", type: "texte" },
          { cle: "recettes", libelle: "Recettes", type: "montant" },
          { cle: "depenses", libelle: "Dépenses", type: "montant" },
        ],
        lignes: [...recettes, ...[...depenses].sort((a, b) => b[1] - a[1]).map(([nature, montant]) => ({ nature, recettes: null, depenses: montant }))],
        note:
          `Résultat de la période : ${resultat === 0 ? "nul" : `${resultat < 0 ? "perte" : "bénéfice"} de ${fmt(Math.abs(resultat))} ${symboleCourt()}`}. ` +
          "Produits et charges enregistrés en comptabilité, hors taxes, payés ou non. L'argent entré et sorti se lit dans la trésorerie.",
      };
    },
  },
  {
    cle: "obligations-fiscales",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Obligations fiscales et sociales",
    description: "TVA, CNPS et impôt sur salaires du mois, et tout ce qui reste à déclarer ou à verser des mois précédents.",
    droit: "comptabilite.ecriture.consulter",
    periode: "situation",
    async executer(organizationId, { au }) {
      const aujourdhui = new Date().toISOString().slice(0, 10);
      const mois = au.slice(0, 7);
      const [calendrier, periodes] = await Promise.all([calendrierTva(db, organizationId, aujourdhui), listerPeriodes(organizationId)]);
      const lignes: { mois: string; obligation: string; montant: number; echeance: string; etat: string }[] = [];
      for (const o of calendrier) {
        const reglee = o.statut === "payee" || o.statut === "credit" || o.statut === "neant";
        if (o.mois > mois || (reglee && o.mois !== mois)) continue;
        lignes.push({ mois: o.mois, obligation: "TVA (DGI)", montant: o.liquidation.aPayer, echeance: o.echeance, etat: LIBELLE_TVA[o.statut] + (o.statut === "a_payer" && o.enRetard ? ", en retard" : "") });
      }
      for (const p of periodes) {
        if (p.statut !== "validee" || p.mois > mois) continue;
        const echeance = echeanceDeclarations(p.mois);
        for (const [obligation, montant, verseLe] of [
          ["Cotisations sociales (CNPS)", p.totalCnps, p.cnpsVerseeLe],
          ["Impôt sur salaires (DGI)", p.totalImpot, p.impotVerseLe],
        ] as const) {
          if (montant === 0 || (verseLe && p.mois !== mois)) continue;
          const etat = verseLe ? `Versé le ${jourIso(verseLe).split("-").reverse().join("/")}` : echeance < aujourdhui ? "À verser, en retard" : "À verser";
          lignes.push({ mois: p.mois, obligation, montant, echeance, etat });
        }
      }
      return {
        colonnes: [
          { cle: "mois", libelle: "Mois", type: "texte" },
          { cle: "obligation", libelle: "Obligation", type: "texte" },
          { cle: "montant", libelle: "Montant", type: "montant" },
          { cle: "echeance", libelle: "Échéance", type: "date" },
          { cle: "etat", libelle: "État", type: "texte" },
        ],
        lignes: lignes.sort((a, b) => b.mois.localeCompare(a.mois)).map((l) => ({ ...l, mois: libelleMois(l.mois) })),
        note: "État au jour de l'édition. Une TVA non déclarée est estimée d'après les écritures. La paie n'y figure qu'une fois validée.",
      };
    },
  },
  {
    cle: "tableau-immobilisations",
    module: "comptabilite",
    rubrique: "Comptabilité",
    titre: "Tableau des immobilisations et amortissements",
    description: "Pour chaque bien : valeur, durée, dotation de l'exercice, amortissements cumulés et valeur nette.",
    droit: "comptabilite.ecriture.consulter",
    periode: "situation",
    async executer(organizationId, { au }) {
      const exercice = au.slice(0, 4);
      const biens = await immobilisationsDe(organizationId, exercice);
      return {
        colonnes: [
          { cle: "code", libelle: "Code", type: "texte" },
          { cle: "designation", libelle: "Désignation", type: "texte" },
          { cle: "categorie", libelle: "Catégorie", type: "texte" },
          { cle: "service", libelle: "Mise en service", type: "date" },
          { cle: "sortie", libelle: "Sortie", type: "date" },
          { cle: "duree", libelle: "Durée (mois)", type: "entier" },
          { cle: "valeur", libelle: "Valeur d'acquisition", type: "montant" },
          { cle: "dotation", libelle: `Dotation ${exercice}`, type: "montant" },
          { cle: "cumul", libelle: "Amortissements cumulés", type: "montant" },
          { cle: "nette", libelle: "Valeur nette", type: "montant" },
        ],
        lignes: biens
          .filter((b) => b.plan.miseEnService <= `${exercice}-12-31`)
          .map((b) => ({
            code: b.code,
            designation: b.designation,
            categorie: CATEGORIES_IMMOBILISATION[b.categorie].libelle,
            service: b.plan.miseEnService,
            sortie: b.plan.sortieLe,
            duree: b.plan.dureeMois,
            valeur: b.plan.valeur,
            dotation: b.dotation,
            cumul: b.cumul,
            nette: b.valeurNette,
          })),
        note: `Situation au 31/12/${exercice}, amortissement linéaire au prorata du temps, d'après les plans.`,
      };
    },
  },
];

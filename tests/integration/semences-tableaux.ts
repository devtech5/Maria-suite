import type { db as Db } from "@/db";
import * as t from "@/db/schema";
import { newId } from "@/lib/ids";
import { ajouterJours, jourLocal, jourSemaine } from "@/modules/presences/calcul";

const J = jourLocal(new Date());
const le = (n: number) => ajouterJours(J, n);
const a = (n: number, heure = "08:00") => new Date(`${le(n)}T${heure}:00Z`);

/**
 * Une activité fictive dans chaque module, datée autour d'aujourd'hui, pour
 * lire tous les blocs des tableaux de bord. `agent` est un compte ordinaire.
 */
export async function semerActivite(db: typeof Db, org: string, agent: string) {
  const o = { organizationId: org };
  const ids = (n: number) => Array.from({ length: n }, () => newId());

  // ----------------------------------------------------------- personnel
  const [svcCompta, svcBtp, svcInfo] = ids(3);
  await db.insert(t.services).values([
    { ...o, id: svcCompta, code: "ZCPT", libelle: "Comptabilité d'essai" },
    { ...o, id: svcBtp, code: "ZBTP", libelle: "Bâtiment d'essai" },
    { ...o, id: svcInfo, code: "ZINF", libelle: "Informatique d'essai" },
  ]);
  const NOMS = ["Agent Un", "Agent Deux", "Agent Trois", "Agent Quatre", "Agent Cinq", "Agent Six"];
  const emp = ids(NOMS.length);
  await db.insert(t.employees).values(
    NOMS.map((nom, i) => ({
      ...o, id: emp[i], matricule: `Z${i}`, nom, poste: "Agent", debut: i === 0 ? le(-40) : "2024-02-01", userId: i === 0 ? agent : null,
      serviceId: [svcCompta, svcBtp, svcInfo][i % 3], service: ["Comptabilité", "Bâtiment", "Informatique"][i % 3], sexe: i % 2 ? "F" : "M", salaireBase: 300_000 + i * 50_000,
      ...(i === 1 ? { contrat: "cdd" as const, fin: le(20) } : {}),
    })),
  );
  const travailles = Array.from({ length: 14 }, (_, i) => -i).filter((n) => jourSemaine(le(n)) <= 5);
  await db.insert(t.presences).values(
    travailles.flatMap((n) => emp.slice(0, 5).filter((_, i) => (i + n) % 4 !== 0 || i === 0).map((employeeId, i) => ({ ...o, employeeId, jour: le(n), arrivee: a(n, i === 2 ? "08:45" : "07:50"), derniereActivite: a(n, "17:00") }))),
  );
  await db.insert(t.conges).values([
    { ...o, employeeId: emp[2], numero: "Z-CG-1", debut: le(5), fin: le(12), joursCentiemes: 600, demandeParUserId: agent },
    { ...o, employeeId: emp[0], numero: "Z-CG-2", debut: le(9), fin: le(10), joursCentiemes: 200, demandeParUserId: agent },
  ]);

  // ------------------------------------------------- clients et commerce
  const [cli1, cli2, fourn] = ids(3);
  await db.insert(t.tiers).values([
    { ...o, id: cli1, code: "ZC1", nom: "Client Alpha", estClient: true },
    { ...o, id: cli2, code: "ZC2", nom: "Client Bravo", estClient: true },
    { ...o, id: fourn, code: "ZF1", nom: "Fournisseur Charlie", estFournisseur: true },
  ]);
  const com = newId();
  await db.insert(t.commerciaux).values({ ...o, id: com, nom: "Agent Un", userId: agent, employeeId: emp[0], objectifMensuel: 20_000_000 });
  const piece = (nature: "devis" | "facture", n: number, statut: "emise" | "acceptee" | "refusee", jour: number, ht: number, plus: object = {}) => ({
    ...o, id: newId(), nature, numero: `Z-${nature}-${n}`, statut, clientId: n % 2 ? cli1 : cli2, clientNom: n % 2 ? "Client Alpha" : "Client Bravo", commercialId: com,
    datePiece: le(jour), emiseLe: a(jour, "15:00"), echeance: le(jour + 30), totalHt: ht, totalTva: Math.round(ht * 0.18), totalTtc: ht + Math.round(ht * 0.18), ...plus,
  });
  const f1 = piece("facture", 1, "emise", -70, 12_000_000, { ecritureNumero: "VE-1" });
  const f2 = piece("facture", 2, "emise", -2, 9_000_000, { ecritureNumero: "VE-2" });
  const f3 = piece("facture", 3, "emise", -100, 5_000_000, { ecritureNumero: "VE-3" });
  const d1 = piece("devis", 1, "acceptee", -30, 25_000_000);
  await db.insert(t.piecesCommerciales).values([f1, f2, f3, d1, piece("devis", 2, "emise", -12, 8_000_000), piece("devis", 3, "emise", 0, 14_000_000), piece("devis", 4, "refusee", -50, 3_000_000)]);
  await db.insert(t.reglementsPiece).values([
    { ...o, pieceId: f1.id, numero: "Z-R1", dateReglement: le(-35), moyen: "banque", montant: 8_000_000 },
    { ...o, pieceId: f3.id, numero: "Z-R2", dateReglement: le(-1), moyen: "banque", montant: 5_900_000 },
  ]);
  await db.insert(t.affaires).values([
    { ...o, numero: "Z-A1", titre: "Immeuble R+4", tiersId: cli1, commercialId: com, montant: 45_000_000, etape: "negociation", probabilite: 75, dateCloturePrevue: le(20) },
    { ...o, numero: "Z-A2", titre: "Villa duplex", tiersId: cli2, commercialId: com, montant: 18_000_000, etape: "proposition", probabilite: 50, dateCloturePrevue: le(-4) },
    { ...o, numero: "Z-A3", titre: "Bureaux", tiersId: cli1, commercialId: com, montant: 25_000_000, etape: "gagnee", probabilite: 100, closeLe: a(0), devisId: d1.id, createdAt: a(-32) },
  ]);
  const plan = newId();
  await db.insert(t.plansProspection).values({ ...o, id: plan, numero: "Z-PP1", commercialId: com, titre: "Zone nord", debut: le(-20), fin: le(40) });
  const [p1, p2] = ids(2);
  await db.insert(t.prospects).values([{ ...o, id: p1, planId: plan, nom: "Prospect Delta", potentiel: 7_000_000 }, { ...o, id: p2, planId: plan, nom: "Prospect Écho", potentiel: 4_000_000 }]);
  await db.insert(t.actionsProspection).values([
    ...["visite_chantier", "visite_chantier", "appel", "appel", "appel", "rendez_vous"].map((canal, i) => ({ ...o, prospectId: i % 2 ? p1 : p2, datePrevue: J, canal, objet: "Découverte", statut: "realisee", compteRendu: "Fait", realiseeLe: a(0), realiseePar: agent })),
    { ...o, prospectId: p1, datePrevue: le(2), canal: "visite", objet: "Relevé sur site" },
  ]);
  await db.insert(t.echangesClients).values([
    { ...o, tiersId: cli1, dateEchange: J, canal: "rendez_vous", objet: "Négociation", compteRendu: "Accord de principe", realiseePar: agent, creePar: agent },
    { ...o, tiersId: cli2, dateEchange: le(1), canal: "appel", objet: "Relancer le devis", statut: "prevue", responsableUserId: agent, creePar: agent },
  ]);

  // ------------------------------------------------------------- terrain
  const [pr1, pr2, pr3] = ids(3);
  await db.insert(t.projets).values([
    { ...o, id: pr1, code: "ZP1", nom: "Immeuble Cocody", clientId: cli1, statut: "en_cours", budget: 80_000_000, debut: le(-90), fin: le(18) },
    { ...o, id: pr2, code: "ZP2", nom: "Villa Bassam", clientId: cli2, statut: "en_cours", budget: 20_000_000, debut: le(-60), fin: le(90) },
    { ...o, id: pr3, code: "ZP3", nom: "Bureaux Plateau", clientId: cli1, statut: "preparation", createdAt: a(-18) },
  ]);
  await db.insert(t.depenses).values([
    { ...o, projetId: pr1, numero: "Z-D1", objet: "Ciment", categorie: "materiaux", montant: 52_000_000, statut: "approuvee", demandeeParUserId: agent },
    { ...o, projetId: pr2, numero: "Z-D2", objet: "Fer", categorie: "materiaux", montant: 18_500_000, statut: "approuvee", demandeeParUserId: agent },
  ]);
  await db.insert(t.journauxChantier).values([
    { ...o, projetId: pr1, jour: J, effectifOuvriers: 14, effectifEncadrement: 2, avancement: 64, epiConformes: true },
    { ...o, projetId: pr1, jour: le(-1), effectifOuvriers: 12, avancement: 62, epiConformes: true },
    { ...o, projetId: pr2, jour: le(-3), effectifOuvriers: 6, avancement: 35, epiConformes: false, incidents: "Chute d'un outil", arretIntemperies: true },
  ]);
  await db.insert(t.postesDqe).values({ ...o, projetId: pr3, lot: "gros_oeuvre", rang: 1, designation: "Béton", unite: "m3", quantiteMilliemes: 10_000, prixUnitaire: 120_000 });
  // Finitions : au planning pour le premier chantier, en réunion de chantier pour le second.
  const phase = newId();
  const tache = (projetId: string, rang: number, titre: string, duree: number, avancement: number, plus: object = {}) => ({ ...o, projetId, rang, titre, duree, avancement, finReelle: avancement === 100 ? le(-2) : null, ...plus });
  await db.insert(t.lignesPlanning).values({ ...o, id: phase, projetId: pr1, rang: 1, titre: "Peinture et finitions" });
  await db.insert(t.lignesPlanning).values([
    tache(pr1, 1, "Peinture des chambres", 30, 40, { parentId: phase }),
    tache(pr1, 2, "Peinture du séjour", 10, 80, { parentId: phase }),
    tache(pr1, 3, "Carrelage et faïence", 12, 90, { parentId: phase }),
    tache(pr1, 4, "Faux plafonds", 8, 100, { parentId: phase }),
    tache(pr1, 5, "Dalle du parking", 9, 10),
  ]);
  await db.insert(t.procesVerbaux).values({
    ...o, numero: "Z-PV-1", type: "chantier", statut: "publie", objet: "Réunion de chantier", dateSeance: le(-4), projetId: pr2, numeroReunion: 1, redigeParUserId: agent, publieLe: a(-4),
    chantier: { meteo: null, intemperies: false, effectifs: [], prochaineReunion: { date: null, heure: null, lieu: "" }, avancement: [{ lot: "Peinture", prevu: 30, realise: 20, observation: "" }, { lot: "Menuiserie aluminium", prevu: null, realise: 55, observation: "" }, { lot: "Gros œuvre", prevu: 100, realise: 100, observation: "" }] },
  });
  await semerPlans(db, org, agent);
  await semerDirection(db, org, agent, [pr1, pr2]);
  const mis = newId();
  await db.insert(t.missions).values({ ...o, id: mis, reference: "Z-M1", nature: "chantier", titre: "Relevé topographique", statut: "en_cours", echeanceLe: a(-1) });
  await db.insert(t.etapesMission).values({ ...o, missionId: mis, ordre: 1, libelle: "Implantation" });

  // ------------------------------------------------------------- finance
  const [caisse, banque] = ids(2);
  await db.insert(t.comptesTresorerie).values([{ ...o, id: caisse, nom: "Caisse", nature: "caisse", compte: "571" }, { ...o, id: banque, nom: "Banque", nature: "banque", compte: "521" }]);
  const ecrire = async (numero: string, jour: string, lignes: { compte: string; debit?: number; credit?: number }[], origine: "saisie" | "reprise" = "saisie") => {
    const id = newId();
    await db.insert(t.ecritures).values({ ...o, id, journal: "OD", numero, exercice: jour.slice(0, 4), dateEcriture: jour, libelle: numero, origine, pieceNumero: numero });
    await db.insert(t.lignesEcriture).values(lignes.map((l, ordre) => ({ ...o, ecritureId: id, libelleCompte: l.compte, ordre, ...l })));
  };
  await ecrire("Z-AN", le(-150), [{ compte: "521", debit: 5_000_000 }, { compte: "101", credit: 5_000_000 }], "reprise");
  await ecrire("Z-E1", le(-35), [{ compte: "521", debit: 8_000_000 }, { compte: "411", credit: 8_000_000 }]);
  await ecrire("Z-E2", J, [{ compte: "521", debit: 5_900_000 }, { compte: "411", credit: 5_900_000 }]);
  await ecrire("Z-E3", J, [{ compte: "605", debit: 450_000 }, { compte: "571", credit: 450_000 }]);
  // Un virement interne : ni entrée, ni sortie.
  await ecrire("Z-E4", J, [{ compte: "571", debit: 1_000_000 }, { compte: "521", credit: 1_000_000 }]);
  const bon = { ...o, caisseId: caisse, beneficiaire: "Quincaillerie", motif: "Outillage", demandeParUserId: agent };
  await db.insert(t.bonsCaisse).values([
    { ...bon, numero: "Z-B1", nature: "fournitures", montant: 300_000, statut: "decaisse", decaisseLe: a(0), ecriture: "Z-E3" },
    { ...bon, numero: "Z-B2", nature: "carburant", montant: 150_000, statut: "decaisse", decaisseLe: a(0), ecriture: "Z-E3", justificatifChemin: "essai/recu.pdf", justificatifNom: "recu.pdf" },
    { ...bon, numero: "Z-B3", nature: "transport", montant: 40_000 },
  ]);
  await db.insert(t.obligationsFiscales).values([
    { ...o, libelle: "Patente", periodicite: "annuelle", echeance: le(12), jourDuMois: 15, organisme: "DGI" },
    { ...o, libelle: "CNPS trimestrielle", periodicite: "trimestrielle", echeance: le(-3), jourDuMois: 15, organisme: "CNPS" },
  ]);
  await db.insert(t.facturesFournisseur).values([
    { ...o, numero: "Z-FF1", referenceFournisseur: "A1", fournisseurId: fourn, fournisseurNom: "Fournisseur Charlie", dateFacture: le(-60), echeance: le(-20), totalHt: 2_000_000, totalTva: 360_000, totalTtc: 2_360_000, ecriture: "AC-1", userId: agent },
    { ...o, numero: "Z-FF2", referenceFournisseur: "A2", fournisseurId: fourn, fournisseurNom: "Fournisseur Charlie", dateFacture: J, echeance: le(5), totalHt: 1_000_000, totalTva: 180_000, totalTtc: 1_180_000, ecriture: "AC-2", userId: agent },
  ]);
  await db.insert(t.commandesAchat).values({ ...o, numero: "Z-CA1", fournisseurId: fourn, fournisseurNom: "Fournisseur Charlie", dateCommande: le(-10), livraisonPrevue: le(-2), statut: "envoyee", totalHt: 3_000_000, totalTtc: 3_000_000 });
  await db.insert(t.budgetsDepartement).values([
    { ...o, numero: "Z-BU1", serviceId: svcCompta, departement: "Comptabilité", exercice: Number(J.slice(0, 4)), lignes: [], total: 10_000_000, statut: "valide", prepareParUserId: agent },
    { ...o, numero: "Z-BU2", serviceId: svcBtp, departement: "Bâtiment", exercice: Number(J.slice(0, 4)), lignes: [], total: 60_000_000, statut: "valide", prepareParUserId: agent },
  ]);
  const per = newId();
  await db.insert(t.periodesPaie).values({ ...o, id: per, mois: J.slice(0, 7), totalBrut: 2_400_000, totalNet: 2_050_000, totalPatronal: 380_000, totalCnps: 420_000, totalImpot: 90_000 });
  await db.insert(t.bulletinsPaie).values(emp.slice(0, 4).map((employeId, i) => ({ ...o, periodeId: per, employeId, matricule: `Z${i}`, nom: NOMS[i], poste: "Agent", salaireBase: 400_000, brut: 600_000, cnpsSalarie: 30_000, baseImposable: 570_000, impot: 20_000, net: 550_000, cnpsPatronal: 60_000, prestationsFamiliales: 20_000, accidentTravail: 15_000, coutTotal: 695_000 })));

  // ----------------------------------------------- stock, parcs, matériel
  const [depot, article, article2] = ids(3);
  await db.insert(t.depots).values({ ...o, id: depot, code: "ZD1", nom: "Dépôt central" });
  await db.insert(t.articles).values([
    { ...o, id: article, reference: "ZART1", designation: "Ciment CPJ 45", seuilAlerte: 50_000, prixAchat: 5_200 },
    { ...o, id: article2, reference: "ZART2", designation: "Fer de 12", seuilAlerte: 20_000, prixAchat: 4_100 },
  ]);
  await db.insert(t.mouvementsStock).values([
    { ...o, depotId: depot, articleId: article, type: "reception", quantite: 100_000, coutUnitaire: 5_200, piece: "Z-BR1", effectueLe: a(-40) },
    { ...o, depotId: depot, articleId: article, type: "vente", quantite: -70_000, coutUnitaire: 5_200, piece: "Z-BL1", effectueLe: a(-3) },
    { ...o, depotId: depot, articleId: article2, type: "reception", quantite: 80_000, coutUnitaire: 4_100, piece: "Z-BR2", effectueLe: a(-2) },
  ]);
  const act = ids(5);
  await db.insert(t.actifs).values([
    { ...o, id: act[0], code: "ZV1", designation: "Pick-up", type: "vehicule", valeurAcquisition: 18_000_000 },
    { ...o, id: act[1], code: "ZI1", designation: "Portable direction", type: "informatique", valeurAcquisition: 650_000, employeId: emp[0] },
    { ...o, id: act[2], code: "ZI2", designation: "Serveur de fichiers", type: "informatique", valeurAcquisition: 2_400_000 },
    { ...o, id: act[3], code: "ZI3", designation: "Imprimante réseau", type: "informatique", valeurAcquisition: 380_000, statut: "entretien" },
    { ...o, id: act[4], code: "ZI4", designation: "Portable études", type: "informatique", valeurAcquisition: 720_000, employeId: emp[1] },
  ]);
  await db.insert(t.vehicules).values({ ...o, actifId: act[0], immatriculation: "ZZ-000-ZZ" });
  await db.insert(t.pleinsCarburant).values([{ ...o, actifId: act[0], volume: 60_000, montant: 45_000, faitLe: a(0) }, { ...o, actifId: act[0], volume: 50_000, montant: 38_000, faitLe: a(-35) }]);
  await db.insert(t.equipementsInformatiques).values([
    { ...o, actifId: act[1], categorie: "portable" }, { ...o, actifId: act[2], categorie: "serveur" }, { ...o, actifId: act[3], categorie: "imprimante" }, { ...o, actifId: act[4], categorie: "portable" },
  ]);
  await db.insert(t.echeances).values([
    { ...o, actifId: act[0], nature: "entretien", echeanceLe: le(-2) },
    { ...o, actifId: act[1], nature: "garantie", echeanceLe: le(200) },
    { ...o, actifId: act[2], nature: "garantie", echeanceLe: le(-30) },
  ]);
  const [lic1, lic2] = ids(2);
  await db.insert(t.licencesLogicielles).values([
    { ...o, id: lic1, logiciel: "Suite bureautique", postes: 1, cout: 240_000, expireLe: le(15) },
    { ...o, id: lic2, logiciel: "Logiciel de dessin", postes: 5, cout: 900_000, expireLe: le(210) },
  ]);
  await db.insert(t.licencesAttribuees).values([{ ...o, licenceId: lic1, actifId: act[1] }, { ...o, licenceId: lic1, actifId: act[4] }, { ...o, licenceId: lic2, actifId: act[4] }]);
  await db.insert(t.fournitures).values([{ ...o, designation: "Ramettes A4", seuil: 5_000 }, { ...o, designation: "Encre noire", seuil: 0 }]);

  // ------------------------------------------------- accueil et quotidien
  const acc = newId();
  await db.insert(t.accueils).values({ ...o, id: acc, nom: "Accueil principal" });
  await db.insert(t.accueilsAgents).values({ ...o, accueilId: acc, userId: agent });
  await db.insert(t.visites).values([
    { ...o, accueilId: acc, numero: "Z-V1", statut: "presente", nom: "Visiteur Un", motif: "Rendez-vous", jetonBadge: `z-${newId()}`, arriveeLe: new Date(), visiteLibelle: "Direction" },
    { ...o, accueilId: acc, numero: "Z-V2", statut: "sortie", nom: "Visiteur Deux", motif: "Livraison", jetonBadge: `z-${newId()}`, arriveeLe: a(-2, "10:00"), sortieLe: a(-2, "11:00"), visiteLibelle: "Magasin" },
  ]);
  await db.insert(t.plis).values([
    { ...o, sens: "arrivee", numero: "Z-CA-1", statut: "impute", nature: "lettre", canal: "main_propre", objet: "Demande de devis", correspondant: "Mairie", delaiReponse: le(-1), imputeUserId: agent, imputePar: agent, imputeLe: a(-3) },
    { ...o, sens: "arrivee", numero: "Z-CA-2", statut: "enregistre", nature: "lettre", canal: "main_propre", objet: "Contentieux secret", correspondant: "Cabinet", confidentiel: true },
  ]);
  await db.insert(t.taches).values([
    { ...o, numero: "Z-T1", titre: "Préparer le dossier", creeParUserId: agent, assigneeUserId: agent, echeance: le(-2) },
    { ...o, numero: "Z-T2", titre: "Appeler le client", creeParUserId: agent, assigneeUserId: agent, echeance: le(1), statut: "en_cours", demarreeLe: a(-1) },
    { ...o, numero: "Z-T3", titre: "Classer les pièces", creeParUserId: agent, assigneeUserId: agent, echeance: J, statut: "terminee", demarreeLe: a(0), termineeLe: a(0) },
  ]);
  await db.insert(t.rapportsJournaliers).values({ ...o, numero: "Z-RJ1", userId: agent, jour: J, statut: "soumis", soumisLe: a(0) });
  const reu = newId();
  await db.insert(t.reunions).values({ ...o, id: reu, numero: "Z-RE1", titre: "Point hebdomadaire", debutPrevu: a(1, "09:00"), organisateurUserId: agent });
  await db.insert(t.reunionParticipants).values({ ...o, reunionId: reu, userId: agent, inviteParUserId: agent });
  const bes = newId();
  await db.insert(t.expressionsBesoins).values({ ...o, id: bes, numero: "Z-EB1", objet: "Écran supplémentaire", demandeurUserId: agent });
  await db.insert(t.lignesBesoin).values({ ...o, besoinId: bes, rang: 1, serviceId: svcInfo, designation: "Écran 24 pouces", quantite: 1 });
  await db.insert(t.campagnes).values({ ...o, titre: "Vœux aux clients", public: "clients", canaux: ["email"], corps: "Bonne année", statut: "envoyee", destinataires: 40, envoyes: 38, echecs: 2, envoyeeLe: a(-1) });
  await db.insert(t.soumissions).values([
    { ...o, numero: "Z-AO1", intitule: "Construction d'une école", autorite: "Conseil régional", statut: "en_preparation", dateLimite: a(4, "17:00") },
    { ...o, numero: "Z-AO2", intitule: "Voirie", autorite: "Mairie", statut: "gagnee", deposeeLe: a(-40) },
  ]);
  await db.insert(t.conventions).values({ ...o, numero: "Z-CV1", intitule: "Maintenance annuelle", sens: "fournisseur", partenaire: "Prestataire", debut: le(-340), fin: le(20) });
}

/** Les plans d'un compte : trois envoyés pour avis, un à transmettre, et un envoi pour simple information. */
export async function semerPlans(db: typeof Db, org: string, compte: string) {
  const piece = (designation: string, avis: "bon_pour_execution" | "vise_observations" | "refuse" | null = null) => ({ designation, reference: "", indice: "A", exemplaires: 2, original: false, avis, observation: "" });
  const bt = (n: number, statut: string, objet: string, pieces: ReturnType<typeof piece>[], plus: object = {}) => ({ id: newId(), organizationId: org, numero: `Z-BT-${n}-${compte.slice(-4)}`, sens: "sortante", statut, objet, mention: "avis", pieces, entreprise: "Bureau de contrôle Delta", emetteurUserId: compte, creePar: compte, ...plus });
  await db.insert(t.transmissions).values([
    bt(1, "traitee", "Plans du séjour", [piece("Plan de calepinage", "bon_pour_execution"), piece("Coupe A-A", "bon_pour_execution"), piece("Plan de plafond", "vise_observations")], { transmiseLe: a(-20), avis: "vise_observations" }),
    bt(2, "transmise", "Plans de la cuisine", [piece("Plan d'agencement"), piece("Élévations")], { transmiseLe: a(-9) }),
    bt(3, "accusee", "Carnet de détails des menuiseries", [piece("Carnet de détails")], { transmiseLe: a(-3) }),
    bt(4, "a_transmettre", "Plans des chambres", [piece("Plan des chambres")], { dateLimite: le(2) }),
    bt(5, "transmise", "Planche d'ambiance", [piece("Planche")], { mention: "information", transmiseLe: a(-1) }),
  ]);
}

/** L'agenda et le plan d'action de la direction, trois visites et deux notes de calcul. */
export async function semerDirection(db: typeof Db, org: string, compte: string, [pr1, pr2]: readonly string[]) {
  const o = { organizationId: org };
  await db.insert(t.evenementsAgenda).values([
    { ...o, titre: "Point avec la banque", debut: a(0, "00:01"), fin: a(0, "23:59"), lieu: "Siège" },
    { ...o, titre: "Visite du chantier Cocody", genre: "visite", debut: a(2, "09:00"), fin: a(2, "10:30"), lieu: "Cocody" },
    { ...o, titre: "Rendez-vous délogé", debut: a(1, "09:00"), fin: a(1, "10:00"), statut: "a_replacer" },
  ]);
  await db.insert(t.suiviDirection).values([
    { ...o, libelle: "Relancer le bureau de contrôle", jour: le(-8), rubrique: "projets", responsableUserId: compte, echeance: le(-1), creeParUserId: compte },
    { ...o, libelle: "Signer la convention", jour: J, rubrique: "projets", decision: false, statut: "realisee", closeLe: a(0), creeParUserId: compte },
  ]);
  const visite = (n: number, statut: "brouillon" | "transmis" | "valide", site: string, redigeParUserId: string | null) => ({
    ...o, numero: statut === "brouillon" ? null : `Z-RV-${n}`, transmisLe: statut === "brouillon" ? null : a(0), reluLe: statut === "valide" ? a(0) : null, modele: "court" as const, statut, site, objet: "suivi" as never, jour: J, redigeParUserId, contenu: { presents: [], constats: [], lots: [], travaux: [], photos: [] } as never,
  });
  await db.insert(t.rapportsVisite).values([visite(1, "transmis", "Terrain de Bingerville", compte), visite(2, "valide", "Villa Bassam", compte), visite(3, "brouillon", "Brouillon d'un autre", null)]);
  const note = (n: number, projetId: string, libelle: string, plus: object = {}) => ({ ...o, projetId, numero: `Z-NC-${n}`, type: "beton", libelle, saisie: {}, resultat: {}, materiaux: [], reglages: {}, reglagesVerifies: true, creeParUserId: compte, ...plus });
  await db.insert(t.notesCalcul).values([note(1, pr1, "Dalle du premier étage"), note(2, pr2, "Semelles filantes"), note(3, pr2, "Note annulée", { annuleeLe: a(0), motifAnnulation: "Erreur de saisie" })]);
}

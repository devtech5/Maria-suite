/**
 * Magasins de chantier : les règles, sans base ni React.
 *
 * Demande de la direction (29 décembre 2026) : un magasinier par lieu de
 * chantier, des bons d'entrée et de sortie, chacun accepté par quelqu'un
 * d'autre que celui qui l'a établi.
 *
 * Un projet se déroule en un ou plusieurs SITES. Chaque site tient un magasin,
 * suivi par un ou plusieurs magasiniers ; un magasinier suit autant de sites
 * qu'on lui en confie. Le bon est la pièce, le mouvement de stock sa
 * conséquence : rien n'entre ni ne sort tant qu'il n'est pas accepté.
 */
import { lireQuantiteSaisie } from "@/modules/projets/journal-regles";
import { UNITES, quantiteValide, type CodeUnite } from "@/lib/quantite";

export type Sens = "entree" | "sortie";
export const LIBELLE_SENS: Record<Sens, string> = { entree: "Bon d'entrée", sortie: "Bon de sortie" };
export const estSens = (v: unknown): v is Sens => v === "entree" || v === "sortie";

export const NATURES = {
  livraison: { sens: "entree", libelle: "Livraison d'un fournisseur", tiers: "Fournisseur" },
  retour: { sens: "entree", libelle: "Retour de matériel prêté", tiers: "Rendu par" },
  transfert_recu: { sens: "entree", libelle: "Arrivée d'un autre site", tiers: "Envoyé par" },
  inventaire: { sens: "entree", libelle: "Stock de départ ou surplus d'inventaire", tiers: null },
  chantier: { sens: "sortie", libelle: "Utilisé sur le chantier", tiers: "Remis à" },
  pret: { sens: "sortie", libelle: "Matériel prêté, à rendre", tiers: "Remis à" },
  transfert: { sens: "sortie", libelle: "Envoi vers un autre site", tiers: "Transporteur" },
  perte: { sens: "sortie", libelle: "Perte, casse ou vol", tiers: null },
} as const satisfies Record<string, { sens: Sens; libelle: string; tiers: string | null }>;
export type Nature = keyof typeof NATURES;
export const estNature = (v: unknown): v is Nature => typeof v === "string" && Object.hasOwn(NATURES, v);
/** Celles qu'on choisit : l'arrivée d'un autre site naît seule, quand l'envoi est accepté. */
export const naturesDe = (sens: Sens): Nature[] => (Object.keys(NATURES) as Nature[]).filter((n) => NATURES[n].sens === sens && n !== "transfert_recu");

export type StatutBon = "a_accepter" | "accepte" | "refuse" | "annule";
export const LIBELLE_STATUT: Record<StatutBon, string> = { a_accepter: "À accepter", accepte: "Accepté", refuse: "Refusé", annule: "Annulé" };
export const estStatut = (v: unknown): v is StatutBon => typeof v === "string" && Object.hasOwn(LIBELLE_STATUT, v);

export type Etat = "bon" | "abime" | "hors_service";
export const LIBELLE_ETAT: Record<Etat, string> = { bon: "Bon état", abime: "Abîmé", hors_service: "Hors service" };
export const estEtat = (v: unknown): v is Etat => typeof v === "string" && Object.hasOwn(LIBELLE_ETAT, v);

/** Les unités d'un magasin : ni l'heure ni le jour ne se rangent sur une étagère. */
export const UNITES_MAGASIN = (Object.keys(UNITES) as CodeUnite[]).filter((u) => u !== "heure" && u !== "jour");
export const estUnite = (v: unknown): v is CodeUnite => (UNITES_MAGASIN as unknown[]).includes(v);

export const LIGNES_MAX = 60;
export const TEXTE_MAX = 500;

// -------------------------------------------------------------------- accès

export interface RolesSite {
  magasiniers: readonly { userId: string }[];
  /** Chef de projet et conducteur de travaux. */
  responsables: readonly string[];
}
export interface ActeurMagasin {
  userId: string;
  superviser: boolean;
}

export const tient = (a: ActeurMagasin, s: RolesSite): boolean => s.magasiniers.some((m) => m.userId === a.userId);
export const conduit = (a: ActeurMagasin, s: RolesSite): boolean => a.superviser || s.responsables.includes(a.userId);
export const voitSite = (a: ActeurMagasin, s: RolesSite): boolean => conduit(a, s) || tient(a, s);

/**
 * Accepter ou refuser : qui conduit le chantier, jamais l'auteur du bon.
 * L'arrivée d'un autre site se reçoit aussi par le magasinier du lieu : c'est
 * lui qui compte ce qui descend du camion.
 */
export const peutDecider = (a: ActeurMagasin, s: RolesSite, bon: { nature: Nature; statut: StatutBon; etabliParUserId: string | null }): boolean =>
  bon.statut === "a_accepter" && bon.etabliParUserId !== a.userId && (conduit(a, s) || (bon.nature === "transfert_recu" && tient(a, s)));

/** Retirer un bon qui attend : son auteur ou qui conduit. Annuler un bon accepté : qui conduit. Une arrivée se refuse, elle ne s'annule pas. */
export const peutAnnuler = (a: ActeurMagasin, s: RolesSite, bon: { nature: Nature; statut: StatutBon; etabliParUserId: string | null }): boolean => {
  if (bon.nature === "transfert_recu") return false;
  if (bon.statut === "a_accepter") return bon.etabliParUserId === a.userId || conduit(a, s);
  return bon.statut === "accepte" && conduit(a, s);
};

// ------------------------------------------------------------------- saisie

export interface NouvelArticleBon {
  designation: string;
  unite: CodeUnite;
  conditionnement: string | null;
  materiel: boolean;
}
export interface LigneSaisie {
  articleId: string | null;
  nouveau: NouvelArticleBon | null;
  quantite: number;
  etat: Etat | null;
  observation: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texte = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Relit les lignes envoyées par le formulaire. Lève avec un message lisible. */
export function normaliserLignes(brut: unknown, nature: Nature): LigneSaisie[] {
  if (!Array.isArray(brut)) throw new Error("Ajoutez au moins un article.");
  if (brut.length > LIGNES_MAX) throw new Error(`${LIGNES_MAX} articles au plus par bon.`);
  const lignes = brut.flatMap((b, i): LigneSaisie[] => {
    const l = (b ?? {}) as Record<string, unknown>;
    const nouveau = l.articleId === "nouveau";
    if (!l.articleId) return [];
    const quantite = lireQuantiteSaisie(texte(l.quantite, 20));
    if (quantite === null) throw new Error(`Ligne ${i + 1} : quantité illisible.`);
    const commun = { quantite, etat: estEtat(l.etat) ? l.etat : null, observation: texte(l.observation, 200) || null };
    if (!nouveau) {
      if (typeof l.articleId !== "string" || !UUID.test(l.articleId)) throw new Error(`Ligne ${i + 1} : article introuvable.`);
      return [{ ...commun, articleId: l.articleId, nouveau: null }];
    }
    if (nature !== "livraison" && nature !== "inventaire") throw new Error("Un nouvel article se crée par un bon d'entrée.");
    const designation = texte(l.designation, 160);
    if (designation.length < 2) throw new Error(`Ligne ${i + 1} : nommez le nouvel article.`);
    if (!estUnite(l.unite)) throw new Error(`Ligne ${i + 1} : choisissez l'unité.`);
    if (!quantiteValide(quantite, l.unite)) throw new Error(`« ${designation} » se compte en entiers.`);
    return [{ ...commun, articleId: null, nouveau: { designation, unite: l.unite, conditionnement: texte(l.conditionnement, 60) || null, materiel: l.materiel === true || l.materiel === "oui" } }];
  });
  if (lignes.length === 0) throw new Error("Ajoutez au moins un article.");
  const vus = new Set<string>();
  for (const l of lignes) {
    const cle = l.articleId ?? `n:${l.nouveau!.designation.toLocaleLowerCase("fr")}`;
    if (vus.has(cle)) throw new Error("Le même article figure deux fois : gardez une seule ligne.");
    vus.add(cle);
  }
  return lignes;
}

/** Ce qui empêche un article d'aller sur ce bon ; nul s'il y a sa place. */
export function refusArticle(nature: Nature, a: { designation: string; unite: CodeUnite; materiel: boolean }, quantite: number): string | null {
  if (!quantiteValide(quantite, a.unite)) return `« ${a.designation} » se compte en entiers.`;
  if (nature === "pret" && !a.materiel) return `« ${a.designation} » est un matériau : il se consomme, il ne se prête pas.`;
  if (nature === "chantier" && a.materiel) return `« ${a.designation} » est du matériel : faites une sortie « ${NATURES.pret.libelle} ».`;
  return null;
}

/** Quantités retenues à l'acceptation. Moins que le bon se justifie, plus ne passe pas : on refait un bon. */
export function refusQuantites(lignes: readonly { designation: string; unite: CodeUnite; quantite: number; acceptee: number }[], note: string | null): string | null {
  for (const l of lignes) {
    if (!Number.isSafeInteger(l.acceptee) || l.acceptee < 0) return `« ${l.designation} » : quantité illisible.`;
    if (l.acceptee > l.quantite) return `« ${l.designation} » : pas plus que ce que dit le bon.`;
    if (l.acceptee > 0 && !quantiteValide(l.acceptee, l.unite)) return `« ${l.designation} » se compte en entiers.`;
  }
  if (lignes.every((l) => l.acceptee === 0)) return "Rien n'est accepté : refusez plutôt le bon.";
  if (lignes.some((l) => l.acceptee !== l.quantite) && !note) return "Une quantité diffère du bon : dites pourquoi.";
  return null;
}

/** Reste dehors d'un matériel prêté, en millièmes. Les retours qui attendent comptent : on ne rend pas deux fois. */
export const resteDehors = (prete: number, rendu: number): number => Math.max(0, prete - rendu);
export const pretEnRetard = (retourPrevu: string | null, aujourdhui: string): boolean => retourPrevu !== null && retourPrevu < aujourdhui;

export type EtatStock = "ok" | "alerte" | "vide" | "negatif";
/** Négatif : sorti sans être entré. On le montre, on ne bloque pas : c'est une entrée oubliée à saisir. */
export const etatStock = (reste: number, seuil: number): EtatStock => (reste < 0 ? "negatif" : reste === 0 ? "vide" : seuil > 0 && reste <= seuil ? "alerte" : "ok");
export const LIBELLE_ETAT_STOCK: Record<EtatStock, string> = { ok: "En stock", alerte: "Bientôt épuisé", vide: "Épuisé", negatif: "Entrée oubliée ?" };

// ------------------------------------------------------ ce que chacun peut faire

/** Le tableau des accès, affiché et imprimé. Un test le compare aux règles ci-dessus. */
export const ACCES_MAGASIN: readonly { geste: string; magasinier: string; responsable: string; supervision: string }[] = [
  { geste: "Voir les magasins", magasinier: "Ses sites", responsable: "Ses chantiers", supervision: "Tous" },
  { geste: "Établir un bon d'entrée ou de sortie", magasinier: "Ses sites", responsable: "Ses chantiers", supervision: "Tous" },
  { geste: "Accepter ou refuser un bon", magasinier: "Seulement l'arrivée d'un autre site", responsable: "Ses chantiers, sauf ses propres bons", supervision: "Tous, sauf ses propres bons" },
  { geste: "Retirer un bon qui attend", magasinier: "Les siens", responsable: "Ses chantiers", supervision: "Tous" },
  { geste: "Annuler un bon accepté", magasinier: "Non", responsable: "Ses chantiers", supervision: "Tous" },
  { geste: "Ajouter un article, fixer son seuil d'alerte", magasinier: "Oui", responsable: "Oui", supervision: "Oui" },
  { geste: "Ouvrir un site, affecter un magasinier", magasinier: "Non", responsable: "Ses chantiers", supervision: "Tous" },
  { geste: "Voir les prix, l'argent, la comptabilité", magasinier: "Non", responsable: "Pas dans ce module", supervision: "Pas dans ce module" },
];

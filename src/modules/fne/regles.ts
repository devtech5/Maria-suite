/**
 * Règles de la FNE, sans base ni réseau : ce que la DGI attend d'une facture,
 * et les refus à dire AVANT d'envoyer.
 *
 * Sources : « Procédure d'interfaçage des entreprises par API », DGI, mai
 * 2025 ; règles de conformité du communiqué du 14 septembre 2026, telles que
 * les résume Lookuptax. À confirmer sur la plateforme de test avec la
 * direction financière avant toute mise en production.
 */
export const REGIMES = {
  RNI: "Réel normal (RNI)",
  RSI: "Réel simplifié (RSI)",
  RME: "Microentreprise (RME)",
  TEE: "Entreprenant (TEE)",
} as const;
export type RegimeFne = keyof typeof REGIMES;

export const MODELES = {
  B2B: "Entreprise ou professionnel (avec NCC)",
  B2C: "Particulier",
  B2G: "Administration",
  B2F: "Client à l'étranger",
} as const;
export type ModeleFne = keyof typeof MODELES;

export const PAIEMENTS = {
  deferred: "À terme",
  cash: "Espèces",
  "mobile-money": "Mobile money",
  transfer: "Virement",
  check: "Chèque",
  card: "Carte bancaire",
} as const;
export type PaiementFne = keyof typeof PAIEMENTS;

/** Devises que la plateforme accepte pour un client à l'étranger. */
export const DEVISES_FNE = ["XOF", "USD", "EUR", "JPY", "CAD", "GBP", "AUD", "CNH", "CHF", "HKD", "NZD"] as const;

export interface LigneFne {
  designation: string;
  /** En millièmes d'unité. */
  quantite: number;
  unite: string;
  /** Montant hors taxes de la ligne, remise déduite. */
  montantHt: number;
  /** Points de base. */
  tauxTva: number;
}

export interface FactureFne {
  modele: ModeleFne;
  paiement: PaiementFne;
  regime: RegimeFne;
  etablissement: string;
  pointDeVente: string;
  client: { nom: string; ncc: string | null; telephone: string | null; email: string | null };
  /** Pour un client à l'étranger : sa devise et le cours, en francs pour une unité. */
  devise: string | null;
  cours: number | null;
  numero: string;
  lignes: LigneFne[];
}

/** NCC : sept chiffres et une lettre majuscule, sans espace. Nul s'il n'en est pas un. */
export function nccNormalise(ncc: string | null): string | null {
  const n = (ncc ?? "").replace(/\s/g, "").toUpperCase();
  return /^\d{7}[A-Z]$/.test(n) ? n : null;
}

/** « +225 07 00 00 00 00 » → « 0700000000 ». Nul hors des préfixes admis. */
export function telephoneIvoirien(telephone: string | null): string | null {
  const t = (telephone ?? "").replace(/[\s.()-]/g, "").replace(/^(?:\+|00)225/, "");
  return /^(?:01|05|07|21|25|27)\d{8}$/.test(t) ? t : null;
}

export const modelePropose = (c: { etranger: boolean; ncc: string | null }): ModeleFne => (c.etranger ? "B2F" : nccNormalise(c.ncc) ? "B2B" : "B2C");

/** Code de TVA de la plateforme. Une exonération légale (TVAD) est réservée aux régimes RME et TEE. */
export function codeTva(tauxBp: number, regime: RegimeFne): "TVA" | "TVAB" | "TVAC" | "TVAD" | null {
  if (tauxBp === 1800) return "TVA";
  if (tauxBp === 900) return "TVAB";
  if (tauxBp === 0) return regime === "RME" || regime === "TEE" ? "TVAD" : "TVAC";
  return null;
}

/** Ce qui empêche l'envoi, en clair. Vide : la facture peut partir. */
export function motifsRefus(f: FactureFne): string[] {
  const motifs: string[] = [];
  if (!f.etablissement.trim() || !f.pointDeVente.trim()) motifs.push("Renseignez l'établissement et le point de vente dans Entreprise, onglet FNE.");
  if (f.modele === "B2B" && !nccNormalise(f.client.ncc)) motifs.push("Le NCC du client est obligatoire : sept chiffres et une lettre.");
  if (f.modele === "B2F") {
    if (!(f.client.telephone ?? "").trim()) motifs.push("Le téléphone du client est obligatoire.");
    if (!f.devise || !(DEVISES_FNE as readonly string[]).includes(f.devise)) motifs.push("Choisissez la devise du client.");
    if (!f.cours || !(f.cours > 0)) motifs.push("Indiquez le cours de la devise.");
  } else if (!telephoneIvoirien(f.client.telephone)) {
    motifs.push("Le téléphone du client doit avoir dix chiffres et commencer par 01, 05, 07, 21, 25 ou 27.");
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((f.client.email ?? "").trim())) motifs.push("L'adresse e-mail du client est obligatoire.");
  if (f.lignes.length === 0) motifs.push("La facture n'a pas de ligne.");
  if (f.lignes.some((l) => l.quantite <= 0 || l.montantHt < 0)) motifs.push("Les quantités et les montants doivent être positifs.");
  if (f.lignes.some((l) => codeTva(l.tauxTva, f.regime) === null)) motifs.push("La FNE n'admet que la TVA à 18 %, 9 % ou 0 %.");
  if ((f.regime === "RME" || f.regime === "TEE") && f.lignes.some((l) => l.tauxTva > 0)) motifs.push("Seuls les régimes réels (RNI, RSI) facturent la TVA.");
  return motifs;
}

/**
 * Corps envoyé à la DGI. La remise est déjà dans le prix unitaire : la
 * procédure ne dit pas si son champ `discount` est un montant ou un
 * pourcentage, et se tromper changerait le total.
 *
 * Seul endroit où un prix devient décimal : le format de la DGI n'a pas de
 * montant de ligne, il faut le lui faire retrouver.
 */
export function corpsVente(f: FactureFne) {
  const etranger = f.modele === "B2F";
  return {
    invoiceType: "sale",
    paymentMethod: f.paiement,
    template: f.modele,
    isRne: false,
    rne: null,
    clientNcc: f.modele === "B2B" ? nccNormalise(f.client.ncc) : "",
    clientCompanyName: f.client.nom,
    clientPhone: etranger ? (f.client.telephone ?? "").trim() : telephoneIvoirien(f.client.telephone),
    clientEmail: (f.client.email ?? "").trim(),
    clientSellerName: "",
    pointOfSale: f.pointDeVente,
    establishment: f.etablissement,
    commercialMessage: `Notre référence : ${f.numero}`,
    footer: "",
    foreignCurrency: etranger ? f.devise : "",
    foreignCurrencyRate: etranger ? f.cours : 0,
    items: f.lignes.map((l) => ({
      taxes: [codeTva(l.tauxTva, f.regime)],
      customTaxes: [],
      reference: "",
      description: l.designation,
      quantity: l.quantite / 1000,
      amount: Number(((l.montantHt * 1000) / l.quantite).toFixed(6)),
      discount: 0,
      measurementUnit: l.unite,
    })),
    customTaxes: [],
    discount: 0,
  };
}

/**
 * Corps d'un avoir : les articles de la facture d'origine et la quantité
 * reprise. Un avoir partiel nomme la ligne de facture que chacune des siennes
 * reprend ; un avoir d'avant ce lien suit l'ordre de la facture.
 */
export function corpsAvoir(articles: readonly string[], origine: readonly { id?: string; quantite: number }[], avoir: readonly { ligneOrigineId?: string | null; quantite: number }[]): { items: { id: string; quantity: number }[] } | { refus: string } {
  const liees = avoir.length > 0 && avoir.every((l) => l.ligneOrigineId);
  const rangs = avoir.map((l, i) => (liees ? origine.findIndex((o) => o.id === l.ligneOrigineId) : i));
  if (articles.length !== origine.length || (!liees && avoir.length !== origine.length) || rangs.includes(-1)) return { refus: "Les lignes de l'avoir ne correspondent plus à celles de la facture certifiée : établissez l'avoir sur la plateforme de la DGI." };
  if (avoir.some((l, i) => l.quantite <= 0 || l.quantite > origine[rangs[i]].quantite)) return { refus: "L'avoir reprend plus que la facture certifiée." };
  return { items: avoir.map((l, i) => ({ id: articles[rangs[i]], quantity: l.quantite / 1000 })) };
}

export interface ReponseFne {
  reference: string;
  jeton: string;
  soldeStickers: number | null;
  fneId: string | null;
  articles: string[];
}

/** Lit la réponse de la DGI. Nul si elle ne porte ni référence ni jeton. */
export function lireReponse(corps: unknown): ReponseFne | null {
  if (!corps || typeof corps !== "object") return null;
  const r = corps as Record<string, unknown>;
  if (typeof r.reference !== "string" || !r.reference || typeof r.token !== "string" || !r.token) return null;
  const facture = (r.invoice && typeof r.invoice === "object" ? r.invoice : {}) as Record<string, unknown>;
  const articles = Array.isArray(facture.items) ? facture.items.map((i) => (i as { id?: unknown })?.id) : [];
  const solde = Number(r.balance_sticker);
  return {
    reference: r.reference,
    jeton: r.token,
    soldeStickers: r.balance_sticker !== undefined && Number.isInteger(solde) ? solde : null,
    fneId: typeof facture.id === "string" ? facture.id : null,
    articles: articles.every((a): a is string => typeof a === "string") ? articles : [],
  };
}

/** Adresse de production : HTTPS, un vrai nom de domaine, sans identifiants. Nulle sinon. */
export function adresseProductionValide(saisie: string): string | null {
  try {
    const u = new URL(saisie.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) return null;
    // La DGI seule : la clé et les données des clients partent à cette adresse.
    if (!/(?:^|\.)dgi\.gouv\.ci$/.test(u.hostname)) return null;
    return u.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Référentiel des pays : ce qu'une installation reprend de son pays.
 *
 * Rien n'est écrit en dur sur les documents : une quincaillerie d'Abidjan
 * imprime « NCC », une de Dakar « NINEA ». Afficher l'un chez l'autre, c'est
 * l'erreur du concurrent.
 *
 * Les taux sont le taux NORMAL, relevé le 30 décembre 2026 dans le tableau
 * « Value-added tax (VAT) rates » de PwC Worldwide Tax Summaries ; pour le
 * Bénin, le Burkina Faso, le Mali, le Togo, le Niger, la Guinée et l'Algérie,
 * qui n'y figurent pas, dans un tableau des TVA d'Afrique francophone. Ce sont
 * des PROPOSITIONS : le taux appliqué est celui que l'entreprise enregistre,
 * et son comptable le confirme. `null` : pas de taux national unique (États-
 * Unis, Brésil…), ou non relevé ; l'entreprise le saisit.
 */
import { reglages } from "./reglages";

export interface ReferentielPays {
  /** Sigle de l'identifiant fiscal. */
  identifiantFiscal: string;
  /** Intitulé long, pour un formulaire. */
  identifiantFiscalLong: string;
  /** Registre du commerce. */
  registre: string;
}

export const ZONES = {
  uemoa: "Afrique de l'Ouest (UEMOA)",
  cemac: "Afrique centrale (CEMAC)",
  afrique: "Reste de l'Afrique",
  europe: "Europe",
  amerique: "Amériques",
  asie: "Asie et Moyen-Orient",
} as const;
export type Zone = keyof typeof ZONES;

export interface Pays extends ReferentielPays {
  code: string;
  nom: string;
  zone: Zone;
  devise: string;
  fuseau: string;
  indicatif: string;
  /** Nom de la taxe sur la consommation : TVA, GST, IVA… */
  taxe: string;
  /** Taux normal, en points de base. */
  tauxBp: number | null;
  /** Membre de l'OHADA : la comptabilité SYSCOHADA y est la règle. */
  ohada: boolean;
}

const PAR_DEFAUT: ReferentielPays = { identifiantFiscal: "N° contribuable", identifiantFiscalLong: "Numéro de contribuable", registre: "RCCM" };

const OHADA = new Set(["BJ", "BF", "CM", "CF", "KM", "CG", "CI", "GA", "GN", "GW", "GQ", "ML", "NE", "CD", "SN", "TD", "TG"]);

/** code | nom | devise | fuseau | indicatif | taxe | taux % | sigle fiscal | intitulé long | registre */
const TABLE: Record<Zone, string> = {
  uemoa: `
CI|Côte d'Ivoire|XOF|Africa/Abidjan|225|TVA|18|NCC|Numéro de compte contribuable (NCC)|RCCM
SN|Sénégal|XOF|Africa/Dakar|221|TVA|18|NINEA|NINEA|RCCM
BJ|Bénin|XOF|Africa/Porto-Novo|229|TVA|18|IFU|Identifiant fiscal unique (IFU)|RCCM
BF|Burkina Faso|XOF|Africa/Ouagadougou|226|TVA|18|IFU|Identifiant financier unique (IFU)|RCCM
GW|Guinée-Bissau|XOF|Africa/Bissau|245|TVA||NIF|Numéro d'identification fiscale (NIF)|RCCM
ML|Mali|XOF|Africa/Bamako|223|TVA|18|NIF|Numéro d'identification fiscale (NIF)|RCCM
NE|Niger|XOF|Africa/Niamey|227|TVA|19|NIF|Numéro d'identification fiscale (NIF)|RCCM
TG|Togo|XOF|Africa/Lome|228|TVA|18|NIF|Numéro d'identification fiscale (NIF)|RCCM`,
  cemac: `
CM|Cameroun|XAF|Africa/Douala|237|TVA|19.25|NIU|Numéro d'identifiant unique (NIU)|RCCM
CF|Centrafrique|XAF|Africa/Bangui|236|TVA||NIF|Numéro d'identification fiscale (NIF)|RCCM
CG|Congo-Brazzaville|XAF|Africa/Brazzaville|242|TVA|18.9|NIU|Numéro d'identifiant unique (NIU)|RCCM
GA|Gabon|XAF|Africa/Libreville|241|TVA|18|NIF|Numéro d'identification fiscale (NIF)|RCCM
GQ|Guinée équatoriale|XAF|Africa/Malabo|240|IVA|15|NIF|Numéro d'identification fiscale (NIF)|RCCM
TD|Tchad|XAF|Africa/Ndjamena|235|TVA|18|NIF|Numéro d'identification fiscale (NIF)|RCCM`,
  afrique: `
DZ|Algérie|DZD|Africa/Algiers|213|TVA|19|NIF|Numéro d'identification fiscale (NIF)|RC
AO|Angola|AOA|Africa/Luanda|244|IVA|14|NIF|Numéro d'identification fiscale (NIF)|Registre du commerce
CV|Cap-Vert|CVE|Atlantic/Cape_Verde|238|IVA|15|NIF|Numéro d'identification fiscale (NIF)|Registre du commerce
KM|Comores|KMF|Indian/Comoro|269|TC||NIF|Numéro d'identification fiscale (NIF)|RCCM
CD|Congo (RDC)|CDF|Africa/Kinshasa|243|TVA|16|NIF|Numéro impôt (NIF)|RCCM
EG|Égypte|EGP|Africa/Cairo|20|VAT|14|TRN|Tax registration number|Commercial register
ET|Éthiopie|ETB|Africa/Addis_Ababa|251|VAT|15|TIN|Taxpayer identification number (TIN)|Business registration
GH|Ghana|GHS|Africa/Accra|233|VAT|15|TIN|Taxpayer identification number (TIN)|Company registration
GN|Guinée|GNF|Africa/Conakry|224|TVA|18|NIF|Numéro d'identification fiscale (NIF)|RCCM
KE|Kenya|KES|Africa/Nairobi|254|VAT|16|PIN|KRA PIN|Business registration
MG|Madagascar|MGA|Indian/Antananarivo|261|TVA|20|NIF|Numéro d'identification fiscale (NIF)|RCS
MA|Maroc|MAD|Africa/Casablanca|212|TVA|20|ICE|Identifiant commun de l'entreprise (ICE)|RC
MU|Maurice|MUR|Indian/Mauritius|230|VAT|15|VAT Reg. No.|VAT registration number|BRN
MR|Mauritanie|MRU|Africa/Nouakchott|222|TVA|16|NIF|Numéro d'identification fiscale (NIF)|RC
MZ|Mozambique|MZN|Africa/Maputo|258|IVA|16|NUIT|NUIT|Registre du commerce
NG|Nigeria|NGN|Africa/Lagos|234|VAT|7.5|TIN|Tax identification number (TIN)|RC
UG|Ouganda|UGX|Africa/Kampala|256|VAT|18|TIN|Taxpayer identification number (TIN)|Company registration
RW|Rwanda|RWF|Africa/Kigali|250|VAT|18|TIN|Taxpayer identification number (TIN)|Company code
ZA|Afrique du Sud|ZAR|Africa/Johannesburg|27|VAT|15|VAT No.|VAT registration number|Company registration
TZ|Tanzanie|TZS|Africa/Dar_es_Salaam|255|VAT|18|TIN|Taxpayer identification number (TIN)|Company registration
TN|Tunisie|TND|Africa/Tunis|216|TVA|19|MF|Matricule fiscal|RNE`,
  europe: `
DE|Allemagne|EUR|Europe/Berlin|49|MwSt|19|USt-IdNr.|Numéro de TVA (USt-IdNr.)|Handelsregister
AT|Autriche|EUR|Europe/Vienna|43|USt|20|UID|Numéro de TVA (UID)|Firmenbuch
BE|Belgique|EUR|Europe/Brussels|32|TVA|21|N° TVA|Numéro de TVA|BCE
DK|Danemark|DKK|Europe/Copenhagen|45|Moms|25|CVR|Numéro CVR|CVR
ES|Espagne|EUR|Europe/Madrid|34|IVA|21|NIF|Número de identificación fiscal (NIF)|Registro Mercantil
FR|France|EUR|Europe/Paris|33|TVA|20|N° TVA|Numéro de TVA intracommunautaire|RCS
GR|Grèce|EUR|Europe/Athens|30|TVA|24|AFM|Numéro fiscal (AFM)|GEMI
IE|Irlande|EUR|Europe/Dublin|353|VAT|23|VAT No.|VAT number|CRO
IT|Italie|EUR|Europe/Rome|39|IVA|22|P. IVA|Partita IVA|Registro delle imprese
LU|Luxembourg|EUR|Europe/Luxembourg|352|TVA|17|N° TVA|Numéro de TVA|RCS
NO|Norvège|NOK|Europe/Oslo|47|MVA|25|Org.nr.|Numéro d'organisation|Foretaksregisteret
NL|Pays-Bas|EUR|Europe/Amsterdam|31|BTW|21|Btw-id|Numéro de TVA (btw-id)|KvK
PL|Pologne|PLN|Europe/Warsaw|48|VAT|23|NIP|Numéro NIP|KRS
PT|Portugal|EUR|Europe/Lisbon|351|IVA|23|NIPC|Número de identificação (NIPC)|Registo comercial
RO|Roumanie|RON|Europe/Bucharest|40|TVA|21|CUI|Cod unic de înregistrare (CUI)|Registrul comerțului
GB|Royaume-Uni|GBP|Europe/London|44|VAT|20|VAT No.|VAT registration number|Companies House
SE|Suède|SEK|Europe/Stockholm|46|Moms|25|VAT No.|Numéro de TVA (momsreg.nr)|Bolagsverket
CH|Suisse|CHF|Europe/Zurich|41|TVA|8.1|IDE|Numéro d'identification (IDE)|Registre du commerce
TR|Turquie|TRY|Europe/Istanbul|90|KDV|20|VKN|Numéro fiscal (VKN)|MERSIS`,
  amerique: `
AR|Argentine|ARS|America/Argentina/Buenos_Aires|54|IVA|21|CUIT|CUIT|IGJ
BR|Brésil|BRL|America/Sao_Paulo|55|ICMS/ISS||CNPJ|CNPJ|Junta Comercial
CA|Canada|CAD|America/Toronto|1|TPS/TVH|5|NE|Numéro d'entreprise (NE)|Registre des entreprises
CL|Chili|CLP|America/Santiago|56|IVA|19|RUT|RUT|Registro de comercio
CO|Colombie|COP|America/Bogota|57|IVA|19|NIT|NIT|Cámara de comercio
US|États-Unis|USD|America/New_York|1|Sales tax||EIN|Employer identification number (EIN)|State registration
HT|Haïti|HTG|America/Port-au-Prince|509|TCA||NIF|Numéro d'identification fiscale (NIF)|Registre du commerce
MX|Mexique|MXN|America/Mexico_City|52|IVA|16|RFC|RFC|Registro público de comercio
PE|Pérou|PEN|America/Lima|51|IGV|18|RUC|RUC|SUNARP
DO|République dominicaine|DOP|America/Santo_Domingo|1|ITBIS|18|RNC|RNC|Registro mercantil`,
  asie: `
SA|Arabie saoudite|SAR|Asia/Riyadh|966|VAT|15|VAT No.|VAT registration number|CR
CN|Chine|CNY|Asia/Shanghai|86|VAT|13|USCC|Unified social credit code|USCC
KR|Corée du Sud|KRW|Asia/Seoul|82|VAT|10|BRN|Business registration number|Corporate registration
AE|Émirats arabes unis|AED|Asia/Dubai|971|VAT|5|TRN|Tax registration number (TRN)|Trade licence
HK|Hong Kong|HKD|Asia/Hong_Kong|852|Aucune|0|BR No.|Business registration number|CR No.
IN|Inde|INR|Asia/Kolkata|91|GST|18|GSTIN|GSTIN|CIN
ID|Indonésie|IDR|Asia/Jakarta|62|PPN|12|NPWP|NPWP|NIB
JP|Japon|JPY|Asia/Tokyo|81|Shōhizei|10|T-number|Numéro d'émetteur qualifié|Numéro de société
LB|Liban|LBP|Asia/Beirut|961|TVA|11|MOF No.|Numéro du ministère des Finances|Registre du commerce
MY|Malaisie|MYR|Asia/Kuala_Lumpur|60|SST||TIN|Tax identification number (TIN)|SSM
PK|Pakistan|PKR|Asia/Karachi|92|GST|18|NTN|National tax number (NTN)|SECP
PH|Philippines|PHP|Asia/Manila|63|VAT|12|TIN|Taxpayer identification number (TIN)|SEC
QA|Qatar|QAR|Asia/Qatar|974|Aucune|0|TIN|Tax identification number (TIN)|CR
SG|Singapour|SGD|Asia/Singapore|65|GST|9|GST Reg. No.|GST registration number|UEN
TH|Thaïlande|THB|Asia/Bangkok|66|VAT|7|TIN|Taxpayer identification number (TIN)|DBD
VN|Viêt Nam|VND|Asia/Ho_Chi_Minh|84|VAT|10|MST|Mã số thuế (MST)|ERC`,
};

export const PAYS: readonly Pays[] = (Object.keys(TABLE) as Zone[]).flatMap((zone) =>
  TABLE[zone]
    .trim()
    .split("\n")
    .map((ligne) => {
      const [code, nom, devise, fuseau, indicatif, taxe, taux, identifiantFiscal, identifiantFiscalLong, registre] = ligne.split("|");
      return {
        code, nom, zone, devise, fuseau, indicatif, taxe, identifiantFiscal, identifiantFiscalLong, registre,
        tauxBp: taux === "" ? null : Math.round(Number(taux) * 100),
        ohada: OHADA.has(code),
      };
    }),
);

const PAR_CODE = new Map(PAYS.map((p) => [p.code, p]));

export const paysDe = (code: string | null | undefined): Pays | undefined => (code ? PAR_CODE.get(code.toUpperCase()) : undefined);

export function referentielPays(code: string | null | undefined): ReferentielPays {
  return paysDe(code) ?? PAR_DEFAUT;
}

/** Nom de la taxe sur les ventes dans le pays de l'entreprise : « TVA », « VAT », « IVA »… */
export function nomTaxe(): string {
  const taxe = paysDe(reglages().pays)?.taxe;
  return !taxe || taxe === "Aucune" ? "Taxe" : taxe;
}

/** « +225 07 00 00 00 00 » : l'exemple des champs de téléphone, sous l'indicatif du pays. */
export const exempleTelephone = (): string => `+${paysDe(reglages().pays)?.indicatif ?? "225"} 07 00 00 00 00`;

/** Les identifiants légaux du pays de l'entreprise. */
export const referentielEntreprise = (): ReferentielPays => referentielPays(reglages().pays);

/** Les devises du référentiel, sans doublon, en ordre alphabétique. */
export const DEVISES: readonly string[] = [...new Set(PAYS.map((p) => p.devise))].sort();

/** Un salaire ne se convient en net que là où la paie du pays sait en déduire le brut. */
export const netConvenuPossible = (): boolean => reglages().pays === "CI";

export type EtatCouverture = "pret" | "a_regler" | "a_construire";

/**
 * Ce que l'application couvre VRAIMENT dans un pays. Montré avant de vendre :
 * une entreprise qui découvre après coup que sa paie n'est pas prête ne
 * recommande pas le logiciel.
 */
export function couverturePays(p: Pays, sansCentimes: boolean): { sujet: string; etat: EtatCouverture; detail: string }[] {
  return [
    { sujet: "Devis, factures, achats, chantiers, équipe, archives", etat: "pret", detail: `Avec ${p.identifiantFiscal} et ${p.registre} sur les documents.` },
    p.tauxBp === null
      ? { sujet: "Taxe sur les ventes", etat: "a_regler", detail: `${p.taxe} : pas de taux national repris ici, saisissez le vôtre.` }
      : { sujet: "Taxe sur les ventes", etat: "pret", detail: p.tauxBp === 0 ? "Pas de taxe générale sur les ventes." : `${p.taxe} au taux normal de ${String(p.tauxBp / 100).replace(".", ",")} %, modifiable.` },
    sansCentimes
      ? { sujet: "Montants", etat: "pret", detail: `${p.devise}, sans centimes, comme l'usage du pays.` }
      : { sujet: "Montants", etat: "pret", detail: `${p.devise}, avec ses centimes, à la saisie comme sur les documents.` },
    p.ohada
      ? { sujet: "Comptabilité", etat: "pret", detail: "SYSCOHADA, le plan comptable du pays." }
      : { sujet: "Comptabilité", etat: "a_construire", detail: "Tenue en SYSCOHADA : le plan comptable du pays reste à ajouter." },
    p.code === "CI"
      ? { sujet: "Paie", etat: "pret", detail: "Bulletin ivoirien : CNPS, CMU, ITS." }
      : { sujet: "Paie", etat: "a_construire", detail: "Les cotisations et l'impôt du pays restent à ajouter." },
    p.code === "CI"
      ? { sujet: "Facture électronique", etat: "a_regler", detail: "FNE : facultative. Clé de la DGI à saisir dans l'onglet FNE, essais et validation par la DGI à mener." }
      : { sujet: "Facture électronique", etat: "a_construire", detail: "Raccordement à étudier selon les règles du pays." },
  ];
}

/**
 * Lire un courrier importé : du texte brut aux champs du modèle, sans base
 * ni React.
 *
 * Deux temps. `reconstituer` remonte les paragraphes à partir des lignes
 * relevées sur une page (lecture optique d'une photo, texte d'un PDF) ; un
 * Word donne déjà un paragraphe par ligne. `analyserCourrier` range ensuite
 * chaque paragraphe : date, destinataire, objet, corps, signataire.
 *
 * Rien ne se perd en silence : ce qui n'entre dans aucun champ (l'en-tête de
 * l'ancien papier, un numéro de téléphone) revient dans `ecarte`, et l'écran
 * le montre. La personne relit toujours avant d'enregistrer.
 */

/** Une ligne relevée sur une page ; coordonnées dans l'unité de la page, y vers le bas. */
export interface LigneLue {
  texte: string;
  page: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Mots qui gardent leur trait d'union quand la ligne se coupe dessus (« rendez-/vous »). */
const APRES_TRAIT = /^(vous|nous|moi|toi|lui|elles?|ils?|on|ci|là|même|mêmes|ce|je|tu|dessous|dessus|joint|jointe|joints|jointes|à-vis)\b/i;

function joindre(avant: string, suite: string): string {
  if (/\p{L}-$/u.test(avant) && /^\p{Ll}/u.test(suite) && !APRES_TRAIT.test(suite)) return avant.slice(0, -1) + suite;
  return /\p{L}-$/u.test(avant) ? avant + suite : `${avant} ${suite}`;
}

/** Un paragraphe par ligne : une ligne pleine se poursuit à la suivante, une ligne courte clôt. */
export function reconstituer(lignes: readonly LigneLue[]): string {
  const utiles = lignes.map((l) => ({ ...l, texte: l.texte.replace(/\s+/g, " ").trim() })).filter((l) => l.texte !== "");
  if (utiles.length === 0) return "";
  const bornes = new Map<number, { gauche: number; droite: number }>();
  for (const l of utiles) {
    const b = bornes.get(l.page);
    bornes.set(l.page, { gauche: Math.min(b?.gauche ?? l.x0, l.x0), droite: Math.max(b?.droite ?? l.x1, l.x1) });
  }
  const ecarts = utiles.flatMap((l, i) => (i > 0 && utiles[i - 1].page === l.page && l.y0 > utiles[i - 1].y0 ? [l.y0 - utiles[i - 1].y0] : [])).sort((a, b) => a - b);
  const pas = ecarts[Math.floor(ecarts.length / 2)] ?? 0;

  const paragraphes: string[] = [];
  utiles.forEach((l, i) => {
    const p = utiles[i - 1];
    if (!p) return void paragraphes.push(l.texte);
    const bp = bornes.get(p.page)!;
    const largeur = Math.max(1, bp.droite - bp.gauche);
    const pleine = p.x1 >= bp.droite - largeur * 0.15;
    const finie = /[.!?:;»]$/.test(p.texte);
    // D'une page à l'autre, la phrase inachevée se poursuit ; les marges peuvent différer.
    if (p.page !== l.page) {
      if (pleine && !finie) paragraphes[paragraphes.length - 1] = joindre(paragraphes.at(-1)!, l.texte);
      else paragraphes.push(l.texte);
      return;
    }
    const retrait = (l.x0 - p.x0) / largeur;
    const alinea = finie && retrait > 0.025;
    const saut = pas > 0 && l.y0 - p.y0 > pas * (finie ? 1.6 : 2.2);
    // Un alinéa rentre depuis la marge ; une date à droite n'en est pas un.
    const memeColonne = retrait <= 0.1 && (retrait >= -0.03 || p.x0 - bp.gauche <= largeur * 0.15);
    const puce = /^([-–•*▪]|\d{1,2}[.)])\s/.test(l.texte);
    if (pleine && memeColonne && !alinea && !saut && !puce) paragraphes[paragraphes.length - 1] = joindre(paragraphes.at(-1)!, l.texte);
    else paragraphes.push(l.texte);
  });
  return paragraphes.join("\n");
}

export interface CourrierLu {
  lieu: string | null;
  /** `AAAA-MM-JJ`. */
  dateCourrier: string | null;
  destinataire: string | null;
  objet: string | null;
  corps: string;
  signataire: string | null;
  fonction: string | null;
  /** Lignes lues qui n'entrent dans aucun champ : à montrer, jamais à taire. */
  ecarte: string[];
}

const sansAccent = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

function iso(jour: number, mois: number, annee: number): string | null {
  const d = new Date(Date.UTC(annee, mois - 1, jour));
  return annee >= 1990 && annee <= 2100 && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour ? d.toISOString().slice(0, 10) : null;
}

/** « Abidjan, le 1er octobre 2026 », « Fait à Bouaké le 03/02/2026 » ; `null` si la ligne n'est pas qu'une date. */
export function lireLieuEtDate(ligne: string): { lieu: string | null; date: string } | null {
  const t = ligne.trim().replace(/[.\s]+$/, "");
  if (t.length > 80) return null;
  const m = /^(?:fait\s+à\s+)?(?:([\p{L}][\p{L}' -]{1,40}?)\s*,?\s+)?(?:le\s+)?(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\s+)?(\d{1,2})\s*(?:er)?\s*(?:[/.-]\s*(\d{1,2})\s*[/.-]\s*|\s([\p{L}]{3,9})\s+)(\d{4})$/iu.exec(t);
  if (!m) return null;
  const mois = m[3] ? Number(m[3]) : MOIS.indexOf(sansAccent(m[4])) + 1;
  const date = mois >= 1 && mois <= 12 ? iso(Number(m[2]), mois, Number(m[5])) : null;
  if (!date) return null;
  const lieu = m[1]?.replace(/\s+le$/i, "").trim() ?? null;
  return { lieu: lieu && !/^(le|date|du)$/i.test(lieu) ? lieu : null, date };
}

// La lecture optique prend parfois le « j » pour un « i », le « O » pour un zéro.
const OBJET = /^[o0]b[jil]et\s*[:;.–-]\s*(.*)$/i;
const APPEL = /^(mesdames|messieurs|madame|monsieur|cher|chère|chers|chères|mademoiselle|excellence)\b[^.:!?]{0,90},?$/i;
const MARQUE_DESTINATAIRE = /^(à|a)(\s*:?$|\s+(l['’]attention|madame|monsieur|messieurs|mesdames|mme|mlle|m\.|la\s|le\s))|^à\s*l['’]attention|^(monsieur|madame|messieurs|mesdames|mademoiselle|mme|mlle|m\.)\s/i;
const REFERENCE = /^([nv]\s*[./]?\s*)?r[ée]f(\.|[ée]rences?)?\s*[:.n°/]/i;
const COORDONNEE = /@|https?:|www\.|^(t[ée]l|cel|fax|contact|e-?mail|bp|b\.p|01 bp|rccm|ncc|cc n)\b/i;
const POLITESSE = /salutation|agr[ée]er|consid[ée]ration|cordialement|sentiments|respectueusement|veuillez croire/i;
const FONCTION = /\b(direct(eur|rice|ion)|g[ée]rant|pr[ée]sident|responsable|chef|cheffe|secr[ée]taire|comptable|assistante?|charg[ée]e?|coordinat(eur|rice)|ing[ée]nieur|architecte|juriste|administrat(eur|rice)|conducteur|conductrice|technicien|technicienne|superviseur|superviseure|commerciale?|agent|stagiaire|consultante?|pdg|dg|drh|daf|service|d[ée]partement|p[ôo]le)\b/i;

const estNom = (t: string) => {
  const mots = t.replace(/^(mme|mlle|m\.|monsieur|madame)\s+/i, "").split(/\s+/);
  return t.length <= 60 && !/[\d:@]/.test(t) && mots.length >= 2 && mots.length <= 6 && mots.every((m) => /^\p{Lu}/u.test(m) || /^(de|du|des|la|le|d['’]\p{L}+)$/iu.test(m)) && !FONCTION.test(t);
};
const propre = (t: string) => t.replace(/[,;]$/, "").trim();

/** Range un texte (un paragraphe par ligne) dans les champs du modèle. */
export function analyserCourrier(texte: string): CourrierLu {
  const lignes = texte
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l !== "");
  const ecarte: string[] = [];
  let lieu: string | null = null;
  let dateCourrier: string | null = null;
  let destinataire: string | null = null;
  let objet: string | null = null;
  const dater = (l: string): boolean => {
    const lu = lireLieuEtDate(l);
    if (!lu) return false;
    if (!dateCourrier) ({ lieu, date: dateCourrier } = lu);
    else ecarte.push(l);
    return true;
  };

  // Le corps commence après l'objet, sinon à la formule d'appel.
  const iObjet = lignes.slice(0, 40).findIndex((l) => OBJET.test(l));
  let debut = 0;
  let entete: string[] = [];
  if (iObjet >= 0) {
    entete = lignes.slice(0, iObjet);
    debut = iObjet + 1;
    objet = OBJET.exec(lignes[iObjet])![1].trim();
    if (!objet && debut < lignes.length && !APPEL.test(lignes[debut])) objet = lignes[debut++];
    objet = objet || null;
  } else {
    const iAppel = lignes.slice(0, 40).findIndex((l) => APPEL.test(l) && l.endsWith(","));
    if (iAppel >= 0) {
      entete = lignes.slice(0, iAppel);
      debut = iAppel;
    } else {
      const iDate = lignes.slice(0, 15).findIndex((l) => lireLieuEtDate(l));
      if (iDate >= 0) {
        dater(lignes[iDate]);
        ecarte.push(...lignes.slice(0, iDate));
        debut = iDate + 1;
      }
    }
  }

  // En tête : date, destinataire ; le reste est le papier de l'expéditeur.
  const restantes: string[] = [];
  let apresDate = -1;
  for (const l of entete) {
    if (dater(l)) apresDate = restantes.length;
    else if (REFERENCE.test(l) || COORDONNEE.test(l)) {
      ecarte.push(l);
    } else restantes.push(l);
  }
  let marque = restantes.findIndex((l) => MARQUE_DESTINATAIRE.test(l));
  // Sans formule reconnue, ce qui suit la date est le destinataire.
  if (marque < 0 && apresDate >= 0 && apresDate < restantes.length) marque = apresDate;
  if (marque >= 0) {
    // La date coupe l'en-tête en deux colonnes : le destinataire tient d'un seul côté.
    const fin = apresDate > marque ? apresDate : restantes.length;
    const bloc = restantes.slice(marque, fin).filter((l) => !/^(à|a)\s*:?$/i.test(l));
    ecarte.push(...restantes.slice(0, marque), ...restantes.slice(fin));
    const texteBloc = bloc.slice(0, 8).join("\n").slice(0, 600);
    destinataire = texteBloc || null;
    ecarte.push(...bloc.slice(8));
  } else ecarte.push(...restantes);

  // En pied : après la formule de politesse, le signataire et sa fonction.
  let corps = lignes.slice(debut);
  const apresCorps: string[] = [];
  let iPolitesse = -1;
  corps.forEach((l, i) => {
    if (POLITESSE.test(l)) iPolitesse = i;
  });
  let signataire: string | null = null;
  let fonction: string | null = null;
  if (iPolitesse >= 0) {
    const pied = corps.slice(iPolitesse + 1);
    corps = corps.slice(0, iPolitesse + 1);
    for (const l of pied) {
      if (dater(l)) continue;
      const t = propre(l);
      if (!signataire && estNom(t)) signataire = t.slice(0, 120);
      else if (!fonction && t.length <= 80 && FONCTION.test(t) && !/^p\W{0,3}j/i.test(t)) fonction = t.replace(/^(le|la|l['’])\s*/i, "").replace(/^\p{Ll}/u, (c) => c.toUpperCase()).slice(0, 120);
      else if (COORDONNEE.test(l) || /^(signature|cachet|sign[ée])\b/i.test(l) || l.length < 3) ecarte.push(l);
      // Pièces jointes, ampliations, post-scriptum : ils font partie du courrier.
      else apresCorps.push(l);
    }
  }
  return { lieu, dateCourrier, destinataire, objet: objet?.slice(0, 200) ?? null, corps: [...corps, ...apresCorps].join("\n"), signataire, fonction, ecarte };
}

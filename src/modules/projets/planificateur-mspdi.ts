import { uniteDevise } from "@/lib/saisie-montant";
import { CHARGE_MAX, DECALAGE_MAX, DUREE_MAX, LIGNES_MAX, PROFONDEUR_MAX, estJour, faitUneBoucle, type Affectation, type LienPlanning, type PlanningCalcule, type TypeLien } from "./planificateur-regles";

/**
 * Échange avec Microsoft Project au format XML (MSPDI), celui que MS Project
 * ouvre et enregistre lui-même (Fichier > Enregistrer sous > XML). Le format
 * .mpp est fermé : il se lit dans MS Project, qui l'enregistre en XML.
 *
 * Tout est pur : du texte entre, du texte sort. Une journée vaut 8 heures
 * (8 h-12 h, 13 h-17 h) ; MS Project compte en minutes, et les montants en
 * centièmes d'unité.
 */

const MINUTES_JOUR = 480;
const DEBUT_JOURNEE = "08:00:00";
const FIN_JOURNEE = "17:00:00";

/** Code MSPDI d'un type de lien. */
const CODE_LIEN: Record<TypeLien, number> = { ff: 0, fd: 1, df: 2, dd: 3 };
const LIEN_DU_CODE: Record<string, TypeLien> = { "0": "ff", "1": "fd", "2": "df", "3": "dd" };

// ----------------------------------------------------------------- écriture

const echapper = (v: string) =>
  v
    // Caractères interdits en XML 1.0, qu'un collage peut amener.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** MS Project compte les coûts en centièmes d'unité, quelle que soit la devise. */
const enCentiemes = (cout: number) => Math.round((cout * 100) / uniteDevise());
const balise = (nom: string, valeur: string | number | null) => (valeur === null ? "" : `<${nom}>${typeof valeur === "string" ? echapper(valeur) : valeur}</${nom}>`);
const duree = (jours: number) => `PT${jours * 8}H0M0S`;
const matin = (jour: string) => `${jour}T${DEBUT_JOURNEE}`;
const soir = (jour: string) => `${jour}T${FIN_JOURNEE}`;

export interface ExportPlanning {
  nom: string;
  planning: PlanningCalcule;
  liens: readonly LienPlanning[];
  affectations: readonly Affectation[];
  notes: ReadonlyMap<string, string>;
  /** Début du projet au calendrier, même quand la première tâche vient plus tard. */
  debut: string;
  joursOuvres: readonly number[];
  feries: ReadonlyMap<string, string>;
}

export function ecrireMspdi(e: ExportPlanning): string {
  const lignes = e.planning.lignes;
  const uid = new Map(lignes.map((l, i) => [l.ligne.id, i + 1]));
  const fin = e.planning.fin ?? e.debut;

  const jourSemaine = Array.from({ length: 7 }, (_, i) => {
    // MSPDI : 1 = dimanche … 7 = samedi.
    const ouvre = e.joursOuvres.includes(i === 0 ? 7 : i);
    const heures = ouvre
      ? "<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>"
      : "";
    return `<WeekDay><DayType>${i + 1}</DayType><DayWorking>${ouvre ? 1 : 0}</DayWorking>${heures}</WeekDay>`;
  }).join("");
  const exceptions = [...e.feries]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(
      ([jour, nom]) =>
        `<Exception><EnteredByOccurrences>0</EnteredByOccurrences><TimePeriod><FromDate>${jour}T00:00:00</FromDate><ToDate>${jour}T23:59:00</ToDate></TimePeriod><Occurrences>1</Occurrences>${balise("Name", nom)}<Type>1</Type><DayWorking>0</DayWorking></Exception>`,
    )
    .join("");
  const calendrier =
    `<Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar><IsBaselineCalendar>0</IsBaselineCalendar><BaseCalendarUID>-1</BaseCalendarUID>` +
    `<WeekDays>${jourSemaine}</WeekDays>${exceptions ? `<Exceptions>${exceptions}</Exceptions>` : ""}</Calendar></Calendars>`;

  const taches = lignes
    .map((l, i) => {
      const t = l.ligne;
      const jalon = !l.phase && t.jalon;
      // Un jalon tombe le soir quand des tâches y mènent, le matin quand il ouvre le projet.
      const instantJalon = e.liens.some((x) => x.successeurId === t.id) ? soir : matin;
      const debut = jalon ? instantJalon(l.debut) : matin(l.debut);
      const finL = jalon ? debut : soir(l.fin);
      const reel = l.phase ? null : t;
      const liens = e.liens
        .filter((x) => x.successeurId === t.id && uid.has(x.predecesseurId))
        .map(
          (x) =>
            `<PredecessorLink><PredecessorUID>${uid.get(x.predecesseurId)}</PredecessorUID><Type>${CODE_LIEN[x.type]}</Type><CrossProject>0</CrossProject>` +
            // Le décalage se compte en dixièmes de minute.
            `<LinkLag>${x.decalage * MINUTES_JOUR * 10}</LinkLag><LagFormat>7</LagFormat></PredecessorLink>`,
        )
        .join("");
      const reference =
        t.refDebut && t.refFin
          ? `<Baseline><Number>0</Number><Start>${jalon ? instantJalon(t.refDebut) : matin(t.refDebut)}</Start><Finish>${jalon ? instantJalon(t.refFin) : soir(t.refFin)}</Finish></Baseline>`
          : "";
      return (
        `<Task><UID>${i + 1}</UID><ID>${i + 1}</ID>${balise("Name", t.titre)}<Manual>0</Manual><Type>1</Type><IsNull>0</IsNull>` +
        `<WBS>${l.numero}</WBS><OutlineNumber>${l.numero}</OutlineNumber><OutlineLevel>${l.niveau + 1}</OutlineLevel><Priority>500</Priority>` +
        `<Start>${debut}</Start><Finish>${finL}</Finish><Duration>${duree(l.duree)}</Duration><DurationFormat>7</DurationFormat>` +
        `<EffortDriven>0</EffortDriven><Estimated>0</Estimated><Milestone>${jalon ? 1 : 0}</Milestone><Summary>${l.phase ? 1 : 0}</Summary><Critical>${l.critique ? 1 : 0}</Critical>` +
        (reel && reel.cout !== null ? `<FixedCost>${enCentiemes(reel.cout)}</FixedCost>` : "") +
        `<FixedCostAccrual>3</FixedCostAccrual><PercentComplete>${l.avancement}</PercentComplete>` +
        (l.cout !== null ? `<Cost>${enCentiemes(l.cout)}</Cost>` : "") +
        (reel?.debutReel ? `<ActualStart>${jalon ? instantJalon(reel.debutReel) : matin(reel.debutReel)}</ActualStart>` : "") +
        (reel?.finReelle ? `<ActualFinish>${jalon ? instantJalon(reel.finReelle) : soir(reel.finReelle)}</ActualFinish>` : "") +
        `<ConstraintType>${reel?.pasAvant ? 4 : 0}</ConstraintType><CalendarUID>-1</CalendarUID>` +
        (reel?.pasAvant ? `<ConstraintDate>${matin(reel.pasAvant)}</ConstraintDate>` : "") +
        balise("Notes", e.notes.get(t.id) || null) +
        `${liens}${reference}</Task>`
      );
    })
    .join("\n");

  const cles = new Map<string, { uid: number; nom: string; max: number }>();
  for (const a of e.affectations) {
    if (!uid.has(a.ligneId)) continue;
    const cle = a.membreId ?? a.nom.trim().toLowerCase();
    const r = cles.get(cle);
    if (r) r.max = Math.max(r.max, a.charge);
    else cles.set(cle, { uid: cles.size + 1, nom: a.nom, max: a.charge });
  }
  const ressources = [...cles.values()]
    .map((r) => `<Resource><UID>${r.uid}</UID><ID>${r.uid}</ID>${balise("Name", r.nom)}<Type>1</Type><IsNull>0</IsNull><MaxUnits>${Math.max(100, r.max) / 100}</MaxUnits><CalendarUID>1</CalendarUID></Resource>`)
    .join("");
  const affectations = e.affectations
    .filter((a) => uid.has(a.ligneId))
    .map((a, i) => {
      const l = lignes[uid.get(a.ligneId)! - 1];
      // Heures entières de travail : la part de chacun sur la durée de la tâche.
      const minutes = Math.round((l.duree * MINUTES_JOUR * a.charge) / 100);
      return (
        `<Assignment><UID>${i + 1}</UID><TaskUID>${uid.get(a.ligneId)}</TaskUID><ResourceUID>${cles.get(a.membreId ?? a.nom.trim().toLowerCase())!.uid}</ResourceUID>` +
        `<Finish>${l.ligne.jalon ? matin(l.fin) : soir(l.fin)}</Finish><Start>${matin(l.debut)}</Start><Units>${a.charge / 100}</Units><Work>PT${Math.floor(minutes / 60)}H${minutes % 60}M0S</Work></Assignment>`
      );
    })
    .join("");

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion>${balise("Name", `${e.nom}.xml`)}${balise("Title", e.nom)}` +
    `<ScheduleFromStart>1</ScheduleFromStart><StartDate>${matin(e.debut)}</StartDate><FinishDate>${soir(fin)}</FinishDate>` +
    `<CurrencyDigits>0</CurrencyDigits><CurrencySymbol>F</CurrencySymbol><CurrencyCode>XOF</CurrencyCode><CurrencySymbolPosition>3</CurrencySymbolPosition>` +
    `<CalendarUID>1</CalendarUID><DefaultStartTime>${DEBUT_JOURNEE}</DefaultStartTime><DefaultFinishTime>${FIN_JOURNEE}</DefaultFinishTime>` +
    `<MinutesPerDay>${MINUTES_JOUR}</MinutesPerDay><MinutesPerWeek>${MINUTES_JOUR * e.joursOuvres.length}</MinutesPerWeek><DaysPerMonth>${Math.round((e.joursOuvres.length * 52) / 12)}</DaysPerMonth>` +
    `<DurationFormat>7</DurationFormat><NewTasksAreManual>0</NewTasksAreManual>\n${calendrier}\n<Tasks>\n${taches}\n</Tasks>\n<Resources>${ressources}</Resources>\n<Assignments>${affectations}</Assignments>\n</Project>\n`
  );
}

// ------------------------------------------------------------------ lecture

interface Noeud {
  nom: string;
  texte: string;
  enfants: Noeud[];
}

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const lireEntites = (t: string) =>
  t.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (tout, e: string) => {
    if (e[0] !== "#") return ENTITES[e] ?? tout;
    const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/**
 * Lecteur XML réduit à ce que MS Project écrit : balises, attributs ignorés,
 * texte, CDATA. Une DTD est refusée : aucune entité externe ni « bombe » ne
 * peut donc entrer par là.
 */
function lireXml(source: string): Noeud {
  const racine: Noeud = { nom: "", texte: "", enfants: [] };
  const pile = [racine];
  let i = 0;
  const illisible = () => new Error("Ce fichier XML est abîmé ou incomplet.");
  while (i < source.length) {
    const ouvre = source.indexOf("<", i);
    if (ouvre === -1) break;
    if (ouvre > i) pile.at(-1)!.texte += lireEntites(source.slice(i, ouvre));
    if (source.startsWith("<!--", ouvre)) {
      const f = source.indexOf("-->", ouvre + 4);
      if (f === -1) throw illisible();
      i = f + 3;
    } else if (source.startsWith("<![CDATA[", ouvre)) {
      const f = source.indexOf("]]>", ouvre + 9);
      if (f === -1) throw illisible();
      pile.at(-1)!.texte += source.slice(ouvre + 9, f);
      i = f + 3;
    } else if (source.startsWith("<!", ouvre)) {
      throw new Error("Ce fichier XML contient une définition de type (DTD) : il est refusé.");
    } else {
      const f = source.indexOf(">", ouvre);
      if (f === -1) throw illisible();
      const contenu = source.slice(ouvre + 1, f);
      i = f + 1;
      if (contenu[0] === "?") continue;
      if (contenu[0] === "/") {
        const nom = contenu.slice(1).trim().replace(/^.*:/, "");
        if (pile.length < 2 || pile.at(-1)!.nom !== nom) throw illisible();
        pile.pop();
        continue;
      }
      const seule = contenu.endsWith("/");
      const nom = (seule ? contenu.slice(0, -1) : contenu).split(/\s/, 1)[0].replace(/^.*:/, "");
      const n: Noeud = { nom, texte: "", enfants: [] };
      pile.at(-1)!.enfants.push(n);
      if (!seule) {
        if (pile.length > 40) throw illisible();
        pile.push(n);
      }
    }
  }
  if (pile.length !== 1 || racine.enfants.length !== 1) throw illisible();
  return racine.enfants[0];
}

const enfant = (n: Noeud | undefined, nom: string) => n?.enfants.find((e) => e.nom === nom);
const tous = (n: Noeud | undefined, nom: string) => n?.enfants.filter((e) => e.nom === nom) ?? [];
const valeur = (n: Noeud | undefined, nom: string) => enfant(n, nom)?.texte.trim() ?? "";

/** « PT24H30M0S » en minutes ; null si absente ou illisible. */
function lireDuree(texte: string): number | null {
  const m = /^P(?:(\d+)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(texte);
  if (!m || texte === "P" || texte === "PT") return null;
  return Math.round(Number(m[1] ?? 0) * 1_440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Number(m[4] ?? 0) / 60);
}

const lireJour = (texte: string) => {
  const j = texte.slice(0, 10);
  return estJour(j) ? j : null;
};

/** Unités en temps écoulé (« 3 jours écoulés ») : sept jours sur sept, 24 h sur 24. */
const ECOULE = new Set(["4", "6", "8", "10", "12", "36", "38", "40", "42", "44"]);

export interface LigneImportee {
  /** Clé du fichier (UID), pour relier dépendances et affectations. */
  uid: string;
  parentUid: string | null;
  titre: string;
  jalon: boolean;
  duree: number;
  pasAvant: string | null;
  avancement: number;
  debutReel: string | null;
  finReelle: string | null;
  cout: number | null;
  refDebut: string | null;
  refFin: string | null;
  notes: string;
}

export interface PlanningImporte {
  titre: string;
  debut: string;
  joursOuvres: number[] | null;
  lignes: LigneImportee[];
  liens: LienPlanning[];
  affectations: { uid: string; nom: string; charge: number }[];
  /** Ce qui n'a pas pu être repris tel quel, à dire à l'utilisateur. */
  remarques: string[];
}

/** Décode un fichier déposé : UTF-8 ou UTF-16, et refuse un .mpp avec la marche à suivre. */
export function decoderFichierProject(octets: Uint8Array): string {
  if (octets[0] === 0xd0 && octets[1] === 0xcf && octets[2] === 0x11 && octets[3] === 0xe0)
    throw new Error("C'est un fichier .mpp. Ouvrez-le dans MS Project, puis Fichier > Enregistrer sous > type « Format XML », et déposez ce fichier XML.");
  const codage = octets[0] === 0xff && octets[1] === 0xfe ? "utf-16le" : octets[0] === 0xfe && octets[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(codage).decode(octets);
}

/** Lit un planning MS Project (XML). `aujourdhui` borne les dates réelles. */
export function lireMspdi(source: string, aujourdhui: string): PlanningImporte {
  const projet = lireXml(source);
  if (projet.nom !== "Project" || !enfant(projet, "Tasks")) throw new Error("Ce fichier XML n'est pas un planning MS Project.");
  const remarques: string[] = [];
  const minutesJour = Number(valeur(projet, "MinutesPerDay")) || MINUTES_JOUR;
  const brutes = tous(enfant(projet, "Tasks"), "Task").filter((t) => valeur(t, "UID") !== "0" && valeur(t, "OutlineLevel") !== "0" && valeur(t, "IsNull") !== "1" && valeur(t, "Active") !== "0");
  if (brutes.length === 0) throw new Error("Ce planning MS Project ne contient aucune tâche.");
  if (brutes.length > LIGNES_MAX) throw new Error(`Ce planning compte ${brutes.length} lignes : ${LIGNES_MAX} au plus par projet.`);

  const enJours = (minutes: number, ecoule: boolean) => minutes / (ecoule ? 1_440 : minutesJour);
  const dates = brutes.map((t) => lireJour(valeur(t, "Start"))).filter((d): d is string => d !== null);
  const annonce = lireJour(valeur(projet, "StartDate"));
  const premiere = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
  const debut = annonce && premiere ? (annonce < premiere ? annonce : premiere) : (annonce ?? premiere ?? aujourdhui);

  // L'arbre se lit au niveau de chaque ligne : la mère est la dernière ligne moins profonde.
  const pile: { uid: string; niveau: number }[] = [];
  const parent = new Map<string, string | null>();
  let aplaties = 0;
  for (const t of brutes) {
    const uid = valeur(t, "UID");
    if (!uid || parent.has(uid)) throw new Error("Ce fichier contient des tâches sans identifiant, ou en double.");
    const niveau = Number(valeur(t, "OutlineLevel")) || 1;
    while (pile.length && pile.at(-1)!.niveau >= niveau) pile.pop();
    if (pile.length >= PROFONDEUR_MAX) {
      aplaties++;
      pile.length = PROFONDEUR_MAX - 1;
    }
    parent.set(uid, pile.at(-1)?.uid ?? null);
    pile.push({ uid, niveau });
  }
  if (aplaties) remarques.push(`${aplaties} ligne(s) au-delà de ${PROFONDEUR_MAX} niveaux ont été remontées.`);
  const phases = new Set([...parent.values()].filter((p): p is string => p !== null));

  let arrondies = 0;
  let contraintes = 0;
  let futures = 0;
  const reelle = (texte: string) => {
    const j = lireJour(texte);
    if (j !== null && j > aujourdhui) {
      futures++;
      return null;
    }
    return j;
  };
  const lignes = brutes.map((t): LigneImportee => {
    const uid = valeur(t, "UID");
    const phase = phases.has(uid);
    const minutes = lireDuree(valeur(t, "Duration")) ?? minutesJour;
    const jours = enJours(minutes, ECOULE.has(valeur(t, "DurationFormat")));
    // Une tâche marquée « jalon » mais qui dure reste une tâche.
    const jalon = !phase && minutes === 0;
    const entiere = Math.min(DUREE_MAX, Math.max(1, Math.ceil(jours - 0.001)));
    if (!phase && !jalon && Math.abs(entiere - jours) > 0.001) arrondies++;
    const contrainte = valeur(t, "ConstraintType");
    const depart = lireJour(valeur(t, "Start"));
    const libre = tous(t, "PredecessorLink").length === 0;
    let pasAvant: string | null = null;
    if (!phase) {
      if (contrainte === "4" || contrainte === "2") pasAvant = lireJour(valeur(t, "ConstraintDate")) ?? depart;
      // Une tâche posée à la main, ou sans prédécesseur, garde la date que le fichier lui donne.
      else if ((valeur(t, "Manual") === "1" || libre) && depart && depart > debut) pasAvant = depart;
      if (["1", "3", "5", "6", "7"].includes(contrainte)) contraintes++;
    }
    let avancement = phase ? 0 : Math.min(100, Math.max(0, Math.round(Number(valeur(t, "PercentComplete")) || 0)));
    let debutReel = phase || avancement === 0 ? null : (reelle(valeur(t, "ActualStart")) ?? (depart && depart <= aujourdhui ? depart : aujourdhui));
    let finReelle = avancement === 100 ? (reelle(valeur(t, "ActualFinish")) ?? aujourdhui) : null;
    if (debutReel && finReelle && debutReel > finReelle) debutReel = finReelle;
    if (jalon && avancement < 100) {
      avancement = 0;
      debutReel = null;
      finReelle = null;
    }
    const coutLu = Number(valeur(t, "Cost") || valeur(t, "FixedCost"));
    const cout = !phase && Number.isFinite(coutLu) && coutLu > 0 ? Math.round((coutLu * uniteDevise()) / 100) : null;
    const base = tous(t, "Baseline").find((b) => (valeur(b, "Number") || "0") === "0");
    const refDebut = lireJour(valeur(base, "Start"));
    const refFin = lireJour(valeur(base, "Finish"));
    const reference = refDebut !== null && refFin !== null && refDebut <= refFin;
    return {
      uid,
      parentUid: parent.get(uid)!,
      titre: (valeur(t, "Name").replace(/\s+/g, " ") || "Sans nom").slice(0, 200).padEnd(2, "."),
      jalon,
      duree: jalon || phase ? 1 : entiere,
      pasAvant,
      avancement,
      debutReel,
      finReelle,
      cout: cout !== null && Number.isSafeInteger(cout) ? cout : null,
      refDebut: reference ? refDebut : null,
      refFin: reference ? refFin : null,
      notes: valeur(t, "Notes").slice(0, 2_000),
    };
  });
  if (arrondies) remarques.push(`${arrondies} durée(s) arrondie(s) au jour ouvré supérieur.`);
  if (contraintes) remarques.push(`${contraintes} contrainte(s) de date de type « au plus tard » ou « doit finir » non reprises.`);
  if (futures) remarques.push(`${futures} date(s) réelle(s) à venir ignorées.`);

  const parUid = new Map(lignes.map((l) => [l.uid, l]));
  const taches = new Map<string, string[]>();
  const feuillesDe = (uid: string): string[] => {
    if (!phases.has(uid)) return [uid];
    const connues = taches.get(uid);
    if (connues) return connues;
    const f = lignes.filter((l) => l.parentUid === uid).flatMap((l) => feuillesDe(l.uid));
    taches.set(uid, f);
    return f;
  };
  const liens = new Map<string, LienPlanning>();
  let perdus = 0;
  for (const t of brutes) {
    const successeur = valeur(t, "UID");
    for (const l of tous(t, "PredecessorLink")) {
      const predecesseur = valeur(l, "PredecessorUID");
      const type = LIEN_DU_CODE[valeur(l, "Type") || "1"];
      const depuisPhase = phases.has(predecesseur);
      const versPhase = phases.has(successeur);
      // « Après la phase » = après chacune de ses tâches ; les autres cas ne se traduisent pas.
      const traduisible = type && parUid.has(predecesseur) && valeur(l, "CrossProject") !== "1" && (!depuisPhase || type === "fd" || type === "ff") && (!versPhase || type === "fd" || type === "dd");
      const amont = traduisible ? feuillesDe(predecesseur) : [];
      const aval = traduisible ? feuillesDe(successeur) : [];
      if (!traduisible || amont.length * aval.length > 2_000) {
        perdus++;
        continue;
      }
      const lag = Number(valeur(l, "LinkLag")) || 0;
      const format = valeur(l, "LagFormat");
      const pourcent = ["19", "20", "51", "52"].includes(format);
      for (const p of amont)
        for (const s of aval) {
          if (p === s) continue;
          const jours = pourcent ? (parUid.get(p)!.duree * lag) / 100 : enJours(lag / 10, ECOULE.has(format));
          const decalage = Math.max(-DECALAGE_MAX, Math.min(DECALAGE_MAX, Math.round(jours))) || 0;
          liens.set(`${p}>${s}`, { predecesseurId: p, successeurId: s, type, decalage });
        }
    }
  }
  if (perdus) remarques.push(`${perdus} dépendance(s) sur des phases ou d'autres projets n'ont pas pu être reprises.`);
  const lesLiens = [...liens.values()];
  if (faitUneBoucle(lesLiens)) throw new Error("Dans ce fichier, des tâches s'attendent en rond : corrigez les dépendances dans MS Project.");

  const noms = new Map(tous(enfant(projet, "Resources"), "Resource").map((r) => [valeur(r, "UID"), { nom: valeur(r, "Name").replace(/\s+/g, " ").slice(0, 120), type: valeur(r, "Type") }]));
  const affectations = new Map<string, { uid: string; nom: string; charge: number }>();
  for (const a of tous(enfant(projet, "Assignments"), "Assignment")) {
    const uid = valeur(a, "TaskUID");
    const r = noms.get(valeur(a, "ResourceUID"));
    if (!r?.nom || !parUid.has(uid) || phases.has(uid)) continue;
    // Une ressource matérielle (type 0) se compte en unités, pas en temps : elle prend 100 %.
    const unites = r.type === "0" ? 1 : Number(valeur(a, "Units")) || 1;
    affectations.set(`${uid}>${r.nom.toLowerCase()}`, { uid, nom: r.nom, charge: Math.min(CHARGE_MAX, Math.max(1, Math.round(unites * 100))) });
  }

  const calendriers = tous(enfant(projet, "Calendars"), "Calendar");
  const calendrier = calendriers.find((c) => valeur(c, "UID") === valeur(projet, "CalendarUID")) ?? calendriers[0];
  const semaine = tous(enfant(calendrier, "WeekDays"), "WeekDay").filter((j) => /^[1-7]$/.test(valeur(j, "DayType")));
  const ouvres = semaine.filter((j) => valeur(j, "DayWorking") === "1").map((j) => (valeur(j, "DayType") === "1" ? 7 : Number(valeur(j, "DayType")) - 1));
  if (calendrier && tous(enfant(calendrier, "Exceptions"), "Exception").length) remarques.push("Les jours fériés suivent le calendrier de l'entreprise, pas celui du fichier.");

  return {
    titre: valeur(projet, "Title") || valeur(projet, "Name"),
    debut,
    joursOuvres: semaine.length === 7 && ouvres.length > 0 ? ouvres.sort((a, b) => a - b) : null,
    lignes,
    liens: lesLiens,
    affectations: [...affectations.values()],
    remarques,
  };
}


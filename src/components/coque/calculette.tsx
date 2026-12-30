"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

import {
  cfaVersEuro,
  depuisTtc,
  ErreurCalcul,
  euroVersCfa,
  evaluer,
  formater,
  lireSaisie,
  marge,
  remise,
  versTtc,
} from "@/lib/calculette";
import { fmt } from "@/lib/format";
import { enFrancCfa, symboleCourt, tauxTvaTexte } from "@/lib/reglages";

const CLE_HISTORIQUE = "maria-calculette";

function lireHistorique(): { expression: string; resultat: string }[] {
  try {
    const brut = localStorage.getItem(CLE_HISTORIQUE);
    const liste = brut ? JSON.parse(brut) : [];
    return Array.isArray(liste) ? liste.slice(0, 10) : [];
  } catch {
    return [];
  }
}

function ecrireHistorique(liste: { expression: string; resultat: string }[]) {
  try {
    localStorage.setItem(CLE_HISTORIQUE, JSON.stringify(liste.slice(0, 10)));
  } catch {
    // Stockage indisponible (navigation privée) : l'historique vit le temps de la page.
  }
}

/** Résultat en direct de la saisie, ou rien tant qu'elle est incomplète. */
function apercu(expression: string): { texte: string; exact: boolean } | { erreur: string } | null {
  if (!expression.trim()) return null;
  try {
    return formater(evaluer(expression));
  } catch (e) {
    return e instanceof ErreurCalcul ? { erreur: e.message } : null;
  }
}

const TOUCHES: { libelle: string; insere?: string; action?: "effacer" | "retour" | "egal"; ton?: "op" | "egal" | "fonction" }[] = [
  { libelle: "C", action: "effacer", ton: "fonction" },
  { libelle: "(", insere: "(", ton: "fonction" },
  { libelle: ")", insere: ")", ton: "fonction" },
  { libelle: "÷", insere: " ÷ ", ton: "op" },
  { libelle: "7", insere: "7" },
  { libelle: "8", insere: "8" },
  { libelle: "9", insere: "9" },
  { libelle: "×", insere: " × ", ton: "op" },
  { libelle: "4", insere: "4" },
  { libelle: "5", insere: "5" },
  { libelle: "6", insere: "6" },
  { libelle: "−", insere: " − ", ton: "op" },
  { libelle: "1", insere: "1" },
  { libelle: "2", insere: "2" },
  { libelle: "3", insere: "3" },
  { libelle: "+", insere: " + ", ton: "op" },
  { libelle: "%", insere: " %", ton: "fonction" },
  { libelle: "0", insere: "0" },
  { libelle: "000", insere: "000" },
  { libelle: ",", insere: "," },
  { libelle: "⌫", action: "retour", ton: "fonction" },
  { libelle: "=", action: "egal", ton: "egal" },
];

function Calcul() {
  const [expression, setExpression] = useState("");
  // Le panneau ne s'ouvre qu'au clic : jamais rendu côté serveur, le stockage local est lisible ici.
  const [historique, setHistorique] = useState(lireHistorique);
  const [copie, setCopie] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  const resultat = useMemo(() => apercu(expression), [expression]);

  useEffect(() => {
    champ.current?.focus();
  }, []);

  function inserer(texte: string) {
    setExpression((e) => e + texte);
    champ.current?.focus();
  }

  function egal() {
    if (!resultat || "erreur" in resultat) return;
    const brut = resultat.texte.replace(/ /g, " ");
    const suivant = [{ expression: expression.trim(), resultat: brut }, ...historique.filter((h) => h.expression !== expression.trim())];
    setHistorique(suivant.slice(0, 10));
    ecrireHistorique(suivant);
    // Le résultat devient la saisie suivante, comme sur une calculette : on enchaîne.
    setExpression(brut.replace(/\s/g, "").replace("−", "-"));
  }

  function toucher(t: (typeof TOUCHES)[number]) {
    if (t.action === "effacer") setExpression("");
    else if (t.action === "retour") setExpression((e) => e.trimEnd().slice(0, -1).trimEnd());
    else if (t.action === "egal") egal();
    else if (t.insere) inserer(t.insere);
    champ.current?.focus();
  }

  async function copier() {
    if (!resultat || "erreur" in resultat) return;
    try {
      await navigator.clipboard.writeText(resultat.texte.replace(/ /g, "").replace(",", ".").replace("−", "-"));
      setCopie(true);
      window.setTimeout(() => setCopie(false), 1500);
    } catch {
      // Presse-papiers refusé : rien à faire, le résultat reste affiché.
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          egal();
        }}
        className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2"
      >
        <input
          ref={champ}
          value={expression}
          onChange={(e) => setExpression(e.target.value)}
          aria-label="Calcul"
          inputMode="decimal"
          autoComplete="off"
          placeholder="25 000 × 3 + 18 %"
          className="chiffres w-full bg-transparent text-right text-[clamp(1rem,5cqw,1.5rem)] outline-none placeholder:text-[var(--encre-faible)]"
        />
        <p className="flex min-h-9 items-baseline justify-end gap-2 text-right" aria-live="polite">
          {resultat && "erreur" in resultat ? (
            <span className="text-xs text-danger-600">{resultat.erreur}</span>
          ) : resultat ? (
            <>
              {!resultat.exact && <span className="text-[11px] text-[var(--encre-faible)]">arrondi</span>}
              <button type="button" onClick={() => void copier()} title="Copier le résultat" className="chiffres text-[clamp(1.5rem,9cqw,3rem)] font-bold">
                {resultat.texte}
              </button>
            </>
          ) : (
            <span className="chiffres text-[clamp(1.5rem,9cqw,3rem)] font-bold text-[var(--encre-faible)]">0</span>
          )}
        </p>
        {copie && <p className="text-right text-[11px] text-valide-600">Copié</p>}
      </form>

      {/* Les touches occupent la hauteur libre : agrandir la fenêtre agrandit le clavier. */}
      <div className="mt-2 grid min-h-[15rem] flex-1 auto-rows-fr grid-cols-4 gap-1.5">
        {TOUCHES.map((t) => (
          <button
            key={t.libelle}
            type="button"
            onClick={() => toucher(t)}
            className={`chiffres min-h-9 rounded-lg text-[clamp(1rem,5.5cqw,1.75rem)] font-semibold ${
              t.ton === "egal"
                ? "col-span-3 bg-marque-600 text-white hover:bg-marque-700"
                : t.ton === "op"
                  ? "bg-marque-50 text-marque-700 hover:bg-marque-100"
                  : t.ton === "fonction"
                    ? "bg-[var(--surface-creuse)] text-[var(--encre-douce)] hover:text-[var(--encre)]"
                    : "border border-[var(--filet)] bg-[var(--surface)] hover:bg-[var(--surface-creuse)]"
            }`}
          >
            {t.libelle}
          </button>
        ))}
      </div>

      {historique.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--encre-faible)]">Derniers calculs</span>
            <button
              type="button"
              onClick={() => {
                setHistorique([]);
                ecrireHistorique([]);
              }}
              className="text-[11px] text-[var(--encre-faible)] hover:underline"
            >
              Effacer
            </button>
          </div>
          <ul className="max-h-28 overflow-y-auto text-right text-xs">
            {historique.map((h) => (
              <li key={h.expression}>
                <button type="button" onClick={() => setExpression(h.expression)} className="chiffres w-full truncate rounded px-1 py-0.5 text-right hover:bg-[var(--surface-creuse)]">
                  <span className="text-[var(--encre-faible)]">{h.expression} =</span> <span className="font-semibold">{h.resultat}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Champ({ libelle, valeur, changer, suffixe }: { libelle: string; valeur: string; changer: (v: string) => void; suffixe?: string }) {
  return (
    <label className="block text-xs">
      <span className="mb-0.5 block text-[var(--encre-faible)]">{libelle}</span>
      <span className="flex items-center rounded-md border border-[var(--filet)] bg-[var(--surface)] pr-2">
        <input value={valeur} onChange={(e) => changer(e.target.value)} inputMode="decimal" className="chiffres h-9 w-full min-w-0 bg-transparent px-2 text-sm outline-none" />
        {suffixe && <span className="text-[var(--encre-faible)]">{suffixe}</span>}
      </span>
    </label>
  );
}

function Ligne({ libelle, valeur, fort }: { libelle: string; valeur: string; fort?: boolean }) {
  return (
    <p className={`flex justify-between gap-3 text-sm ${fort ? "font-semibold" : "text-[var(--encre-douce)]"}`}>
      <span>{libelle}</span>
      <span className="chiffres">{valeur}</span>
    </p>
  );
}

const F = (v: number) => `${fmt(v)} ${symboleCourt()}`;

type LigneOutil = { libelle: string; valeur: string; fort?: boolean };

/** Lignes du résultat d'un outil, ou le message d'une saisie impossible (division par zéro…). */
function calculerOutil(
  outil: "tva" | "remise" | "marge" | "euro",
  sens: "ht" | "ttc",
  a: string,
  b: string,
  x: ReturnType<typeof lireSaisie>,
  y: ReturnType<typeof lireSaisie>,
): { lignes: LigneOutil[]; erreur: string | null } {
  try {
    if (outil === "tva" && x && y) {
      const r = sens === "ttc" ? depuisTtc(x, y) : versTtc(x, y);
      return {
        lignes: [
          { libelle: "Hors taxes", valeur: F(r.ht), fort: sens === "ttc" },
          { libelle: "TVA", valeur: F(r.tva) },
          { libelle: "TTC", valeur: F(r.ttc), fort: sens === "ht" },
        ],
        erreur: null,
      };
    }
    if (outil === "remise" && x && y) {
      const r = remise(x, y);
      return { lignes: [{ libelle: "Remise", valeur: `− ${F(r.remise)}` }, { libelle: "Net à payer", valeur: F(r.net), fort: true }], erreur: null };
    }
    if (outil === "marge" && x && y) {
      const r = marge(x, y);
      return {
        lignes: [
          { libelle: "Marge", valeur: F(r.marge), fort: true },
          { libelle: "Taux de marge (sur l'achat)", valeur: r.tauxMarge ?? "—" },
          { libelle: "Taux de marque (sur la vente)", valeur: r.tauxMarque ?? "—" },
        ],
        erreur: null,
      };
    }
    if (outil === "euro") {
      const lignes: LigneOutil[] = [];
      if (x) lignes.push({ libelle: `${a.trim()} €`, valeur: F(euroVersCfa(x)), fort: true });
      if (y) lignes.push({ libelle: `${b.trim()} ${symboleCourt()}`, valeur: `${cfaVersEuro(y)} €`, fort: true });
      return { lignes, erreur: null };
    }
    return { lignes: [], erreur: null };
  } catch (e) {
    return { lignes: [], erreur: e instanceof Error ? e.message : "Calcul impossible." };
  }
}

/** Les calculs de tous les jours au comptoir et au bureau, au franc près. */
function Outils() {
  const [outil, setOutil] = useState<"tva" | "remise" | "marge" | "euro">("tva");
  const [a, setA] = useState("");
  const [b, setB] = useState(() => tauxTvaTexte());
  const [sens, setSens] = useState<"ht" | "ttc">("ttc");

  function choisir(o: typeof outil) {
    setOutil(o);
    setA("");
    setB(o === "tva" ? tauxTvaTexte() : o === "remise" ? "10" : "");
  }

  const x = lireSaisie(a);
  const y = lireSaisie(b);

  const { lignes, erreur } = calculerOutil(outil, sens, a, b, x, y);
  const rendu: ReactNode = erreur ? (
    <p className="text-xs text-danger-600">{erreur}</p>
  ) : lignes.length === 0 ? (
    <p className="text-xs text-[var(--encre-faible)]">Saisissez les montants.</p>
  ) : (
    lignes.map((l) => <Ligne key={l.libelle} {...l} />)
  );

  const ONGLETS = [
    ["tva", "TVA"],
    ["remise", "Remise"],
    ["marge", "Marge"],
    ["euro", "Euro"],
  ] as const;
  // La conversion s'appuie sur la parité fixe du franc CFA : sans objet ailleurs.
  const onglets = enFrancCfa() ? ONGLETS : ONGLETS.filter(([cle]) => cle !== "euro");

  return (
    <div>
      <div className="mb-3 grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-[var(--surface-creuse)] p-1 text-xs">
        {onglets.map(([cle, libelle]) => (
          <button
            key={cle}
            type="button"
            onClick={() => choisir(cle)}
            className={`h-8 rounded-md font-medium ${outil === cle ? "bg-[var(--surface)] shadow-sm" : "text-[var(--encre-douce)]"}`}
          >
            {libelle}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {outil === "tva" && (
          <>
            <Champ libelle={sens === "ttc" ? "Prix TTC" : "Prix hors taxes"} valeur={a} changer={setA} suffixe={symboleCourt()} />
            <Champ libelle="Taux" valeur={b} changer={setB} suffixe="%" />
            <div className="col-span-2 flex gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={sens === "ttc"} onChange={() => setSens("ttc")} /> Je connais le TTC
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={sens === "ht"} onChange={() => setSens("ht")} /> Je connais le HT
              </label>
            </div>
          </>
        )}
        {outil === "remise" && (
          <>
            <Champ libelle="Prix" valeur={a} changer={setA} suffixe={symboleCourt()} />
            <Champ libelle="Remise" valeur={b} changer={setB} suffixe="%" />
          </>
        )}
        {outil === "marge" && (
          <>
            <Champ libelle="Prix d'achat" valeur={a} changer={setA} suffixe={symboleCourt()} />
            <Champ libelle="Prix de vente" valeur={b} changer={setB} suffixe={symboleCourt()} />
          </>
        )}
        {outil === "euro" && (
          <>
            <Champ libelle="Euros" valeur={a} changer={setA} suffixe="€" />
            <Champ libelle="Francs CFA" valeur={b} changer={setB} suffixe={symboleCourt()} />
          </>
        )}
      </div>

      <div className="mt-3 space-y-1 rounded-lg bg-[var(--surface-creuse)] px-3 py-2">{rendu}</div>
      {outil === "euro" && <p className="mt-2 text-[11px] text-[var(--encre-faible)]">Parité fixe du franc CFA : 1 € = 655,957 F.</p>}
      {outil === "tva" && <p className="mt-2 text-[11px] text-[var(--encre-faible)]">La taxe s&apos;extrait du TTC à {fmt(1)} {symboleCourt()} près, comme en comptabilité.</p>}
    </div>
  );
}

/** Taille et position de la fenêtre, gardées d'une ouverture à l'autre. */
interface Cadre {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

const CLE_CADRE = "maria-calculette-cadre";
const LARGEUR_MIN = 280;
const HAUTEUR_MIN = 440;

function lireCadre(): Cadre | null {
  try {
    const brut = localStorage.getItem(CLE_CADRE);
    const c = brut ? (JSON.parse(brut) as Partial<Cadre>) : null;
    if (c && [c.x, c.y, c.largeur, c.hauteur].every((v) => typeof v === "number" && Number.isFinite(v))) return c as Cadre;
  } catch {
    // Stockage indisponible : la fenêtre s'ouvre à sa place par défaut.
  }
  return null;
}

/** Ramène la fenêtre dans l'écran : jamais perdue hors champ après un changement de taille d'écran. */
function dansLEcran(c: Cadre): Cadre {
  const l = Math.min(Math.max(c.largeur, LARGEUR_MIN), window.innerWidth - 16);
  const h = Math.min(Math.max(c.hauteur, HAUTEUR_MIN), window.innerHeight - 16);
  return {
    largeur: l,
    hauteur: h,
    x: Math.min(Math.max(8, c.x), window.innerWidth - l - 8),
    y: Math.min(Math.max(8, c.y), window.innerHeight - h - 8),
  };
}

function cadreParDefaut(): Cadre {
  const largeur = Math.min(340, window.innerWidth - 16);
  return dansLEcran({ largeur, hauteur: 540, x: window.innerWidth - largeur - 24, y: 64 });
}

/**
 * Calculette de l'en-tête, ouverte à tout utilisateur connecté : elle
 * ne lit ni n'écrit rien sur le serveur, et ne demande donc aucun droit.
 *
 * Une fenêtre flottante : elle se déplace par sa barre de titre, se
 * redimensionne par son coin (le clavier grandit avec elle) et reste ouverte
 * pendant qu'on travaille dans la page. Taille et position sont retenues.
 */
export function Calculette() {
  const [ouvert, setOuvert] = useState(false);
  const [onglet, setOnglet] = useState<"calcul" | "outils">("calcul");
  const [cadre, setCadre] = useState<Cadre | null>(null);
  const glisse = useRef<{ dx: number; dy: number } | null>(null);
  const tire = useRef<{ x: number; y: number; largeur: number; hauteur: number } | null>(null);

  function retenir(c: Cadre) {
    try {
      localStorage.setItem(CLE_CADRE, JSON.stringify(c));
    } catch {
      // Navigation privée : la position vaut pour la page.
    }
  }

  function basculer() {
    if (!ouvert) setCadre(dansLEcran(lireCadre() ?? cadreParDefaut()));
    setOuvert((o) => !o);
  }

  useEffect(() => {
    if (!ouvert) return;
    const echap = (e: KeyboardEvent) => e.key === "Escape" && setOuvert(false);
    const redimension = () => setCadre((c) => (c ? dansLEcran(c) : c));
    document.addEventListener("keydown", echap);
    window.addEventListener("resize", redimension);
    return () => {
      document.removeEventListener("keydown", echap);
      window.removeEventListener("resize", redimension);
    };
  }, [ouvert]);

  function debutGlisser(e: ReactPointerEvent<HTMLDivElement>) {
    if (!cadre || (e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    glisse.current = { dx: e.clientX - cadre.x, dy: e.clientY - cadre.y };
  }
  function glisser(e: ReactPointerEvent<HTMLDivElement>) {
    const g = glisse.current;
    if (!g) return;
    setCadre((c) => (c ? dansLEcran({ ...c, x: e.clientX - g.dx, y: e.clientY - g.dy }) : c));
  }
  function finGlisser() {
    if (!glisse.current) return;
    glisse.current = null;
    if (cadre) retenir(cadre);
  }

  function debutTirer(e: ReactPointerEvent<HTMLDivElement>) {
    if (!cadre) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    tire.current = { x: e.clientX, y: e.clientY, largeur: cadre.largeur, hauteur: cadre.hauteur };
  }
  function tirer(e: ReactPointerEvent<HTMLDivElement>) {
    const t = tire.current;
    if (!t) return;
    setCadre((c) => (c ? dansLEcran({ ...c, largeur: t.largeur + e.clientX - t.x, hauteur: t.hauteur + e.clientY - t.y }) : c));
  }
  function finTirer() {
    if (!tire.current) return;
    tire.current = null;
    if (cadre) retenir(cadre);
  }

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        onClick={basculer}
        aria-label="Calculette"
        aria-expanded={ouvert}
        title="Calculette"
        className={`flex size-9 items-center justify-center rounded-lg hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)] ${ouvert ? "bg-[var(--surface-creuse)] text-[var(--encre)]" : "text-[var(--encre-douce)]"}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15v3M8 18h.01M12 18h.01" />
        </svg>
      </button>

      {ouvert && cadre && (
        <div
          role="dialog"
          aria-label="Calculette"
          style={{ left: cadre.x, top: cadre.y, width: cadre.largeur, height: cadre.hauteur }}
          className="@container fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-2xl"
        >
          {/* Barre de titre : la poignée de déplacement. */}
          <div
            onPointerDown={debutGlisser}
            onPointerMove={glisser}
            onPointerUp={finGlisser}
            onPointerCancel={finGlisser}
            className="flex shrink-0 cursor-grab touch-none select-none items-center justify-between gap-2 border-b border-[var(--filet)] px-3 py-2 active:cursor-grabbing"
            title="Glisser pour déplacer"
          >
            <div className="flex items-center gap-2">
              <svg viewBox="0 0 20 20" aria-hidden className="size-4 text-[var(--encre-faible)]" fill="currentColor">
                {[5, 10, 15].flatMap((x) => [7, 13].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />))}
              </svg>
              <div className="flex gap-1 text-sm">
                {(
                  [
                    ["calcul", "Calcul"],
                    ["outils", "Outils"],
                  ] as const
                ).map(([cle, libelle]) => (
                  <button
                    key={cle}
                    type="button"
                    onClick={() => setOnglet(cle)}
                    className={`rounded-md px-2.5 py-1 font-medium ${onglet === cle ? "bg-marque-50 text-marque-700" : "text-[var(--encre-douce)] hover:text-[var(--encre)]"}`}
                  >
                    {libelle}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const c = cadreParDefaut();
                  setCadre(c);
                  retenir(c);
                }}
                aria-label="Remettre la calculette à sa place"
                title="Remettre à sa place"
                className="flex size-7 items-center justify-center rounded-md text-[var(--encre-faible)] hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)]"
              >
                <svg viewBox="0 0 20 20" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 10a6 6 0 1 0 2-4.5M4 4v3.5h3.5" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setOuvert(false)}
                aria-label="Fermer la calculette"
                className="flex size-7 items-center justify-center rounded-md text-lg leading-none text-[var(--encre-faible)] hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)]"
              >
                ×
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">{onglet === "calcul" ? <Calcul /> : <Outils />}</div>
          {/* Coin de redimensionnement. */}
          <div
            onPointerDown={debutTirer}
            onPointerMove={tirer}
            onPointerUp={finTirer}
            onPointerCancel={finTirer}
            title="Glisser pour redimensionner"
            aria-hidden
            className="absolute bottom-0 right-0 size-5 cursor-nwse-resize touch-none"
          >
            <svg viewBox="0 0 20 20" className="size-5 text-[var(--encre-faible)]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M16 8 8 16M16 12l-4 4" />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}

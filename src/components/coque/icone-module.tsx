import type { CSSProperties, ReactNode } from "react";

import type { CleIcone } from "@/lib/navigation";

/**
 * Icônes des modules, au trait : une grille de 24, un trait de 2, bouts et
 * angles arrondis. Tracés repris de Lucide (licence ISC).
 *
 * Chaque module a sa teinte : le trait dans la couleur franche, posé sur un
 * carré arrondi de la même couleur très claire (`PastilleModule`, écran
 * d'accueil). Dans la barre latérale, l'icône prend la couleur du texte.
 */

type Teinte = { trait: string; fond: string };

const T = {
  vert: { trait: "#2f7d46", fond: "#e3f1e7" },
  rouge: { trait: "#d0453f", fond: "#fbe6e5" },
  bleu: { trait: "#3a6fd8", fond: "#e5edfc" },
  ciel: { trait: "#1689c2", fond: "#e0f1fa" },
  orange: { trait: "#e1761a", fond: "#fdeedd" },
  violet: { trait: "#7b4fd9", fond: "#eee8fc" },
  rose: { trait: "#d1477d", fond: "#fbe6ef" },
  sarcelle: { trait: "#12897c", fond: "#dff3f0" },
  ambre: { trait: "#b57b14", fond: "#faf0da" },
  ardoise: { trait: "#4e5d6f", fond: "#e9edf2" },
  indigo: { trait: "#4f46e5", fond: "#e7e6fd" },
} satisfies Record<string, Teinte>;

const L = (d: string) => <path d={d} />;
const C = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} />;
const R = (x: number, y: number, w: number, h: number, rx: number) => <rect x={x} y={y} width={w} height={h} rx={rx} />;

const FEUILLE = (
  <>
    {L("M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z")}
    {L("M14 2v4a2 2 0 0 0 2 2h4")}
  </>
);
const PRESSE_PAPIERS = (
  <>
    {R(8, 2, 8, 4, 1)}
    {L("M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2")}
  </>
);
const CALCULETTE = (
  <>
    {R(4, 2, 16, 20, 2)}
    {L("M8 6h8M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01")}
  </>
);

const ICONES: Record<CleIcone, { teinte: Teinte; dessin: ReactNode }> = {
  accueil: { teinte: T.violet, dessin: <>{R(3, 3, 7, 7, 1)}{R(14, 3, 7, 7, 1)}{R(14, 14, 7, 7, 1)}{R(3, 14, 7, 7, 1)}</> },
  maison: {
    teinte: T.orange,
    dessin: (
      <>
        {L("M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8")}
        {L("M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z")}
      </>
    ),
  },
  "tableau-de-bord": { teinte: T.vert, dessin: <>{L("M3 3v16a2 2 0 0 0 2 2h16")}{R(7, 9, 4, 8, 1)}{R(14, 6, 4, 11, 1)}</> },
  validations: { teinte: T.rouge, dessin: <>{PRESSE_PAPIERS}{L("m9 14 2 2 4-4")}</> },
  rapports: {
    teinte: T.bleu,
    dessin: (
      <>
        {L("M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z")}
        {L("M21.21 15.89A10 10 0 1 1 8 2.83")}
      </>
    ),
  },
  bilan: { teinte: T.ambre, dessin: <>{L("M3 3v16a2 2 0 0 0 2 2h16")}{L("m7 15 4-4 3 3 6-7")}{L("M16 7h4v4")}</> },
  audit: { teinte: T.rouge, dessin: <>{C(11, 11, 8)}{L("m21 21-4.3-4.3")}{L("m8 11 2 2 4-4")}</> },
  enquetes: { teinte: T.indigo, dessin: <>{PRESSE_PAPIERS}{L("M12 11h4M12 16h4M8 11h.01M8 16h.01")}</> },
  securite: {
    teinte: T.ardoise,
    dessin: L("M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"),
  },
  commercial: {
    teinte: T.orange,
    dessin: (
      <>
        {L("M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z")}
        {C(7.5, 7.5, 0.5)}
      </>
    ),
  },
  stock: {
    teinte: T.ambre,
    dessin: (
      <>
        {L("M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z")}
        {L("M12 22V12m-8.7-5 8.7 5 8.7-5M7.5 4.27l9 5.15")}
      </>
    ),
  },
  achats: { teinte: T.indigo, dessin: <>{C(8, 21, 1)}{C(19, 21, 1)}{L("M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12")}</> },
  prestataires: {
    teinte: T.sarcelle,
    dessin: L("M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"),
  },
  marches: {
    teinte: T.ambre,
    dessin: (
      <>
        {L("m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Zm-14 0 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z")}
        {L("M7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2")}
      </>
    ),
  },
  projets: {
    teinte: T.ciel,
    dessin: (
      <>
        {L("M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z")}
        {L("M8 10v4M12 10v2M16 10v6")}
      </>
    ),
  },
  calculs: {
    teinte: T.orange,
    dessin: (
      <>
        {L("M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z")}
        {L("m14.5 12.5 2-2m-5-1 2-2m-5-1 2-2m7 11 2-2")}
      </>
    ),
  },
  missions: {
    teinte: T.rose,
    dessin: <>{L("M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0")}{C(12, 10, 3)}</>,
  },
  actifs: {
    teinte: T.ambre,
    dessin: (
      <>
        {R(2, 6, 20, 8, 1)}
        {L("M17 14v7M7 14v7M17 3v3M7 3v3M10 14 2.3 6.3M14 6l7.7 7.7M8 6l8 8")}
      </>
    ),
  },
  "parc-auto": {
    teinte: T.bleu,
    dessin: (
      <>
        {L("M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2")}
        {C(7, 17, 2)}
        {L("M9 17h6")}
        {C(17, 17, 2)}
      </>
    ),
  },
  "parc-informatique": { teinte: T.indigo, dessin: <>{R(2, 3, 20, 14, 2)}{L("M8 21h8M12 17v4")}</> },
  comptabilite: { teinte: T.sarcelle, dessin: CALCULETTE },
  tresorerie: {
    teinte: T.ciel,
    dessin: (
      <>
        {L("M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1")}
        {L("M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4")}
      </>
    ),
  },
  personnel: { teinte: T.violet, dessin: <>{L("M16 10h2M16 14h2M6.17 15a3 3 0 0 1 5.66 0")}{C(9, 11, 2)}{R(2, 5, 20, 14, 2)}</> },
  presences: { teinte: T.vert, dessin: <>{C(12, 12, 10)}{L("M12 6v6l4 2")}</> },
  planning: {
    teinte: T.bleu,
    dessin: (
      <>
        {L("M8 2v4M16 2v4")}
        {R(3, 4, 18, 18, 2)}
        {L("M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01")}
      </>
    ),
  },
  anniversaires: {
    teinte: T.rose,
    dessin: (
      <>
        {L("M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8")}
        {L("M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01")}
      </>
    ),
  },
  contacts: { teinte: T.sarcelle, dessin: <>{L("M16 2v2M7 22v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2M8 2v2")}{C(12, 11, 3)}{R(3, 4, 18, 18, 2)}</> },
  reglement: {
    teinte: T.ardoise,
    dessin: (
      <>
        {L("M15 12h-5M15 8h-5M19 17V5a2 2 0 0 0-2-2H4")}
        {L("M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3")}
      </>
    ),
  },
  guide: {
    teinte: T.vert,
    dessin: <>{L("M12 7v14")}{L("M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z")}</>,
  },
  support: { teinte: T.sarcelle, dessin: <>{C(12, 12, 10)}{C(12, 12, 4)}{L("m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24")}</> },
  visiteurs: { teinte: T.indigo, dessin: <>{L("m16 11 2 2 4-4M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2")}{C(9, 7, 4)}</> },
  courrier: { teinte: T.rouge, dessin: <>{R(2, 4, 20, 16, 2)}{L("m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7")}</> },
  transmissions: {
    teinte: T.ciel,
    dessin: (
      <>
        {L("M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z")}
        {L("m21.854 2.147-10.94 10.939")}
      </>
    ),
  },
  taches: { teinte: T.violet, dessin: L("m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8") },
  meeting: { teinte: T.bleu, dessin: <>{L("m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5")}{R(2, 6, 14, 12, 2)}</> },
  messagerie: { teinte: T.sarcelle, dessin: L("M7.9 20A9 9 0 1 0 4 16.1L2 22Z") },
  "boite-mail": {
    teinte: T.rouge,
    dessin: (
      <>
        {L("M22 12h-6l-2 3h-4l-2-3H2")}
        {L("M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z")}
      </>
    ),
  },
  documents: { teinte: T.bleu, dessin: <>{FEUILLE}{L("M10 9H8M16 13H8M16 17H8")}</> },
  archives: { teinte: T.ambre, dessin: <>{R(2, 3, 20, 5, 1)}{L("M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4")}</> },
  utilisateurs: {
    teinte: T.ardoise,
    dessin: (
      <>
        {C(18, 15, 3)}
        {C(9, 7, 4)}
        {L("M10 15H6a4 4 0 0 0-4 4v2m19.7-4.6-.9-.3m-5.6-2.2-.9-.3m2.3 5.1.3-.9m2.2-6.5.3-.9m.2 7.4-.4-1m-2.4-5.4-.4-1m-2.1 5.3 1-.4m5.4-2.8 1-.4")}
      </>
    ),
  },
  entreprise: {
    teinte: T.ardoise,
    dessin: (
      <>
        {L("M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z")}
        {L("M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2m12-13h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4")}
      </>
    ),
  },
  demarrage: { teinte: T.sarcelle, dessin: <>{FEUILLE}{L("M12 12v6m3-3-3-3-3 3")}</> },
  communication: { teinte: T.orange, dessin: L("m3 11 18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6") },
  journal: { teinte: T.ardoise, dessin: L("M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2") },
};

/**
 * L'icône seule, au trait. `teinte` la colore dans la couleur du module ;
 * sans elle, elle prend la couleur du texte (barre latérale).
 */
export function IconeModule({ cle, className, teinte = false }: { cle: CleIcone; className?: string; teinte?: boolean }) {
  const icone = ICONES[cle];
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      focusable="false"
      className={className}
      fill="none"
      stroke="currentColor"
      style={teinte ? ({ "--teinte-trait": icone.teinte.trait, color: "var(--teinte-trait-affichee, var(--teinte-trait))" } as CSSProperties) : undefined}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icone.dessin}
    </svg>
  );
}

/** L'icône dans son carré arrondi teinté : la tuile de l'écran d'accueil. */
export function PastilleModule({ cle, className }: { cle: CleIcone; className?: string }) {
  const { teinte } = ICONES[cle];
  return (
    // Les couleurs passent par des variables : en thème sombre, `.pastille-module`
    // (globals.css) assombrit le fond et éclaircit le trait.
    <span
      className={`pastille-module flex items-center justify-center rounded-[28%] ${className ?? ""}`}
      style={{ "--teinte-fond": teinte.fond, "--teinte-trait": teinte.trait } as CSSProperties}
    >
      <IconeModule cle={cle} teinte className="size-[48%]" />
    </span>
  );
}

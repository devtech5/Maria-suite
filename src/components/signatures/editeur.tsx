"use client";

import { useRef, useState, type PointerEvent } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { newId } from "@/lib/ids";
import { enregistrerPreparation, supprimerBrouillon, type SaisiePreparation } from "@/modules/documents/signatures/actions";
import { calerZone, ECHELLE, paraphesPartout, SIGNATAIRES_MAX, TYPES_ZONE, ZONES, type SignatairePrepare, type TypeZone, type Zone } from "@/modules/documents/signatures/regles";

import { styleZone } from "./marque";
import { PdfDemande } from "./pdf-demande";

export interface Membre {
  userId: string;
  nom: string;
}

/** Une couleur par signataire, la même dans la liste et sur le document. */
const COULEURS = ["#2c4d74", "#b47516", "#1f8a5c", "#a23b72", "#6b4fa0", "#0e7c86", "#c0392b", "#7d6638"];
const couleurDe = (rang: number) => COULEURS[rang % COULEURS.length];

type Reglages = Pick<SaisiePreparation, "mode" | "echeance" | "relanceJours" | "codeSecurite"> & { message: string };

/**
 * L'éditeur d'une demande : à gauche qui signe et comment, à droite le
 * document où l'on pose les zones de chacun. On choisit un signataire, un
 * type de zone, puis on touche la page ; la zone se déplace et s'étire
 * ensuite au doigt ou à la souris.
 */
export function EditeurDemande({
  demandeId,
  pages,
  membres,
  moi,
  initial,
}: {
  demandeId: string;
  pages: number;
  membres: Membre[];
  moi: string;
  initial: Reglages & { signataires: SignatairePrepare[]; zones: Zone[] };
}) {
  const [signataires, setSignataires] = useState(initial.signataires);
  const [zones, setZones] = useState(initial.zones);
  const [reglages, setReglages] = useState<Reglages>({ mode: initial.mode, echeance: initial.echeance, relanceJours: initial.relanceJours, codeSecurite: initial.codeSecurite, message: initial.message });
  const [actif, setActif] = useState<string | null>(initial.signataires[0]?.id ?? null);
  const [outil, setOutil] = useState<TypeZone | null>(null);
  const [choisie, setChoisie] = useState<string | null>(null);
  const op = useOperation();

  const rangDe = new Map(signataires.map((s, i) => [s.id, i]));
  const regler = (r: Partial<Reglages>) => setReglages((avant) => ({ ...avant, ...r }));
  const modifier = (id: string, m: Partial<SignatairePrepare>) => setSignataires((l) => l.map((s) => (s.id === id ? { ...s, ...m } : s)));

  const ajouter = (userId: string | null) => {
    const membre = membres.find((m) => m.userId === userId);
    const s: SignatairePrepare = { id: newId(), nom: membre?.nom ?? "", fonction: null, userId: membre?.userId ?? null, email: null, telephone: null };
    setSignataires((l) => [...l, s]);
    setActif(s.id);
    setOutil("signature");
  };
  const retirer = (id: string) => {
    setSignataires((l) => l.filter((s) => s.id !== id));
    setZones((l) => l.filter((z) => z.signataireId !== id));
    if (actif === id) setActif(signataires.find((s) => s.id !== id)?.id ?? null);
  };
  const deplacer = (rang: number, pas: number) =>
    setSignataires((l) => {
      const copie = [...l];
      [copie[rang], copie[rang + pas]] = [copie[rang + pas], copie[rang]];
      return copie;
    });

  const poser = (page: number, e: PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!outil || !actif) {
      setChoisie(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const { largeur, hauteur } = ZONES[outil];
    // Centrée sous le doigt.
    const zone = calerZone({
      id: newId(),
      signataireId: actif,
      type: outil,
      page,
      x: ((e.clientX - r.left) / r.width) * ECHELLE - largeur / 2,
      y: ((e.clientY - r.top) / r.height) * ECHELLE - hauteur / 2,
      largeur,
      hauteur,
    });
    setZones((l) => [...l, zone]);
    setChoisie(zone.id);
    setOutil(null);
  };

  const saisie = (): SaisiePreparation => ({ ...reglages, signataires, zones });
  const envoyer = async () => {
    const accord = await confirmer("Envoyer la demande ?", {
      detail: `${signataires.length} signataire${signataires.length > 1 ? "s" : ""}. Une fois partie, elle ne se modifie plus : il faudrait l'annuler et en préparer une autre.`,
      action: "Envoyer",
    });
    if (accord) op.lancer(() => enregistrerPreparation(demandeId, saisie(), true));
  };
  const disponibles = membres.filter((m) => !signataires.some((s) => s.userId === m.userId));

  return (
    <div className="grid gap-5 lg:grid-cols-[23rem_minmax(0,1fr)]">
      <div className="space-y-5">
        <section className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-bold">1. Qui signe</h2>
          <ol className="mt-3 space-y-2">
            {signataires.map((s, rang) => (
              <li key={s.id} className={`rounded-lg border p-3 ${actif === s.id ? "border-marque-500" : "border-[var(--filet)]"}`}>
                <div className="flex items-center gap-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: couleurDe(rang) }}>
                    {rang + 1}
                  </span>
                  {s.userId ? (
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {s.nom}
                      {s.userId === moi && <span className="font-normal text-[var(--encre-faible)]"> (vous)</span>}
                    </span>
                  ) : (
                    <input value={s.nom} onChange={(e) => modifier(s.id, { nom: e.target.value })} aria-label={`Nom du signataire ${rang + 1}`} placeholder="Nom et prénom" className={`${CLASSE_CHAMP} min-w-0 flex-1`} />
                  )}
                  {reglages.mode === "sequentiel" && signataires.length > 1 && (
                    <span className="flex">
                      <BoutonIcone libelle={`Faire signer ${s.nom || "ce signataire"} plus tôt`} inactif={rang === 0} onClick={() => deplacer(rang, -1)}>
                        ↑
                      </BoutonIcone>
                      <BoutonIcone libelle={`Faire signer ${s.nom || "ce signataire"} plus tard`} inactif={rang === signataires.length - 1} onClick={() => deplacer(rang, 1)}>
                        ↓
                      </BoutonIcone>
                    </span>
                  )}
                  <BoutonIcone libelle={`Retirer ${s.nom || "ce signataire"}`} onClick={() => retirer(s.id)}>
                    ×
                  </BoutonIcone>
                </div>
                <div className="mt-2 space-y-2">
                  <input value={s.fonction ?? ""} onChange={(e) => modifier(s.id, { fonction: e.target.value || null })} aria-label={`Qualité de ${s.nom || "ce signataire"}`} placeholder="Qualité (facultatif) : gérant, prestataire…" className={CLASSE_CHAMP} />
                  {!s.userId && (
                    <>
                      <input value={s.telephone ?? ""} onChange={(e) => modifier(s.id, { telephone: e.target.value || null })} type="tel" aria-label={`Téléphone de ${s.nom || "ce signataire"}`} placeholder="WhatsApp : 07 00 00 00 00" className={`${CLASSE_CHAMP} chiffres`} />
                      <input value={s.email ?? ""} onChange={(e) => modifier(s.id, { email: e.target.value || null })} type="email" aria-label={`E-mail de ${s.nom || "ce signataire"}`} placeholder="E-mail (facultatif)" className={CLASSE_CHAMP} />
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {signataires.length < SIGNATAIRES_MAX && (
            <div className="mt-3 flex flex-wrap gap-2">
              <select value="" onChange={(e) => e.target.value && ajouter(e.target.value)} aria-label="Ajouter un collaborateur" className={`${CLASSE_CHAMP} flex-1`}>
                <option value="">+ Un collaborateur</option>
                {disponibles.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.nom}
                    {m.userId === moi ? " (vous)" : ""}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => ajouter(null)} className="h-cible flex-1 whitespace-nowrap rounded-lg border border-[var(--filet)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                + Un extérieur
              </button>
            </div>
          )}
          <p className="mt-2 text-xs text-[var(--encre-faible)]">Un prestataire ou un client signe sur son téléphone, sans compte, depuis un lien personnel.</p>
        </section>

        <section className="space-y-4 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-bold">2. Comment</h2>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Ordre des signatures</legend>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-creuse)] p-1">
              {(["sequentiel", "parallele"] as const).map((m) => (
                <label key={m} className={`cursor-pointer rounded-md px-2 py-2 text-center text-sm font-semibold has-focus-visible:outline-2 ${reglages.mode === m ? "bg-[var(--surface)] shadow-sm" : "text-[var(--encre-douce)]"}`}>
                  <input type="radio" name="mode" checked={reglages.mode === m} onChange={() => regler({ mode: m })} className="sr-only" />
                  {m === "sequentiel" ? "L'un après l'autre" : "Tous ensemble"}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Champ libelle="À signer avant le">
              <input type="date" value={reglages.echeance} onChange={(e) => regler({ echeance: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
            </Champ>
            <Champ libelle="Relance">
              <select value={reglages.relanceJours} onChange={(e) => regler({ relanceJours: Number(e.target.value) })} className={CLASSE_CHAMP}>
                <option value={0}>Aucune</option>
                <option value={1}>Chaque jour</option>
                {[2, 3, 7].map((n) => (
                  <option key={n} value={n}>
                    Tous les {n} jours
                  </option>
                ))}
              </select>
            </Champ>
          </div>
          <Champ libelle="Mot aux signataires (facultatif)">
            <textarea value={reglages.message} onChange={(e) => regler({ message: e.target.value })} maxLength={500} rows={2} className={`${CLASSE_CHAMP} h-auto py-2`} />
          </Champ>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={reglages.codeSecurite} onChange={(e) => regler({ codeSecurite: e.target.checked })} className="mt-0.5 size-4" />
            <span>
              Exiger un code de sécurité des extérieurs
              <span className="block text-xs text-[var(--encre-faible)]">Six chiffres que vous donnez de vive voix : un lien intercepté ne suffit plus pour signer.</span>
            </span>
          </label>
        </section>
      </div>

      <section className="min-w-0">
        <div className="sticky -top-4 lg:-top-6 z-10 -mx-1 mb-3 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-1 text-sm font-bold">3. Où signer</h2>
            {signataires.length > 0 && (
              <select value={actif ?? ""} onChange={(e) => setActif(e.target.value)} aria-label="Signataire dont on pose les zones" className="h-9 max-w-48 rounded-lg border-2 bg-[var(--surface)] px-2 text-sm font-semibold" style={{ borderColor: couleurDe(rangDe.get(actif ?? "") ?? 0) }}>
                {signataires.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {i + 1}. {s.nom || "Sans nom"}
                  </option>
                ))}
              </select>
            )}
            {TYPES_ZONE.map((t) => (
              <button
                key={t}
                type="button"
                disabled={!actif}
                aria-pressed={outil === t}
                title={ZONES[t].aide}
                onClick={() => setOutil(outil === t ? null : t)}
                className={`h-9 rounded-lg border px-3 text-sm font-semibold disabled:opacity-40 ${outil === t ? "border-marque-600 bg-marque-600 text-white" : "border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`}
              >
                {ZONES[t].libelle}
              </button>
            ))}
            {pages > 1 && (
              <button
                type="button"
                disabled={signataires.length === 0}
                onClick={() => setZones((l) => [...l.filter((z) => z.type !== "paraphe"), ...paraphesPartout(signataires.map((s) => s.id), pages, newId)])}
                className="h-9 rounded-lg px-2 text-sm font-semibold text-marque-600 hover:underline disabled:opacity-40"
              >
                Parapher toutes les pages
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-[var(--encre-douce)]" role="status">
            {!actif
              ? "Ajoutez d'abord un signataire."
              : outil
                ? `Touchez la page à l'endroit de la zone « ${ZONES[outil].libelle} ».`
                : "Choisissez une zone, puis touchez la page. Glissez pour déplacer, tirez le coin pour agrandir."}
          </p>
        </div>

        <PdfDemande
          demandeId={demandeId}
          calque={(page) => (
            <div data-calque className={`absolute inset-0 ${outil && actif ? "cursor-crosshair" : ""}`} onPointerDown={(e) => poser(page, e)}>
              {zones
                .filter((z) => z.page === page)
                .map((z) => {
                  const rang = rangDe.get(z.signataireId) ?? 0;
                  return (
                    <ZonePosee
                      key={z.id}
                      zone={z}
                      couleur={couleurDe(rang)}
                      nom={signataires[rang]?.nom || `Signataire ${rang + 1}`}
                      choisie={choisie === z.id}
                      onChoisir={() => {
                        setChoisie(z.id);
                        setActif(z.signataireId);
                      }}
                      onChange={(n) => setZones((l) => l.map((x) => (x.id === z.id ? n : x)))}
                      onRetirer={() => setZones((l) => l.filter((x) => x.id !== z.id))}
                    />
                  );
                })}
            </div>
          )}
        />
      </section>

      <div className="sticky -bottom-4 lg:-bottom-6 z-20 -mx-4 border-t border-[var(--filet)] bg-[var(--surface)] px-4 py-3 lg:col-span-2 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              if (await confirmer("Supprimer ce brouillon ?", { detail: "Le document d'origine reste dans la bibliothèque." })) op.lancer(() => supprimerBrouillon(demandeId));
            }}
            className="mr-auto h-cible rounded-lg px-3 text-sm font-semibold text-danger-600 hover:bg-danger-50"
          >
            Supprimer
          </button>
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => enregistrerPreparation(demandeId, saisie(), false))} className="h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
            Enregistrer
          </button>
          <button type="button" disabled={op.enCours} onClick={envoyer} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
            {op.enCours ? "Un instant…" : "Envoyer à signer"}
          </button>
        </div>
        <Retour resultat={op.resultat} />
      </div>
    </div>
  );
}

function BoutonIcone({ libelle, inactif, onClick, children }: { libelle: string; inactif?: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-label={libelle} title={libelle} disabled={inactif} onClick={onClick} className="grid size-8 shrink-0 place-items-center rounded-md text-base text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)] disabled:opacity-30">
      {children}
    </button>
  );
}

const PAS_CLAVIER: Record<string, [number, number]> = { ArrowLeft: [-50, 0], ArrowRight: [50, 0], ArrowUp: [0, -50], ArrowDown: [0, 50] };

function ZonePosee({
  zone,
  couleur,
  nom,
  choisie,
  onChoisir,
  onChange,
  onRetirer,
}: {
  zone: Zone;
  couleur: string;
  nom: string;
  choisie: boolean;
  onChoisir: () => void;
  onChange: (z: Zone) => void;
  onRetirer: () => void;
}) {
  const prise = useRef<{ x: number; y: number; zone: Zone; etire: boolean } | null>(null);

  const saisir = (e: PointerEvent<HTMLElement>, etire: boolean) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    prise.current = { x: e.clientX, y: e.clientY, zone, etire };
    onChoisir();
  };
  const bouger = (e: PointerEvent<HTMLElement>) => {
    const p = prise.current;
    const calque = e.currentTarget.closest("[data-calque]");
    if (!p || !calque) return;
    const r = calque.getBoundingClientRect();
    const dx = ((e.clientX - p.x) / r.width) * ECHELLE;
    const dy = ((e.clientY - p.y) / r.height) * ECHELLE;
    onChange(
      calerZone(
        p.etire
          ? { ...p.zone, largeur: Math.min(p.zone.largeur + dx, ECHELLE - p.zone.x), hauteur: Math.min(p.zone.hauteur + dy, ECHELLE - p.zone.y) }
          : { ...p.zone, x: p.zone.x + dx, y: p.zone.y + dy },
      ),
    );
  };
  const lacher = () => {
    prise.current = null;
  };

  return (
    <div
      data-zone={zone.type}
      role="group"
      tabIndex={0}
      aria-label={`${ZONES[zone.type].libelle} de ${nom}. Flèches pour déplacer, Suppr pour retirer.`}
      onPointerDown={(e) => saisir(e, false)}
      onPointerMove={bouger}
      onPointerUp={lacher}
      onPointerCancel={lacher}
      onKeyDown={(e) => {
        if (e.key === "Delete" || e.key === "Backspace") return onRetirer();
        const pas = PAS_CLAVIER[e.key];
        if (!pas) return;
        e.preventDefault();
        onChange(calerZone({ ...zone, x: zone.x + pas[0], y: zone.y + pas[1] }));
      }}
      className="absolute cursor-move touch-none select-none rounded-sm border-2 outline-offset-2"
      style={{ ...styleZone(zone), borderColor: couleur, background: `color-mix(in srgb, ${couleur} ${choisie ? 24 : 13}%, transparent)`, color: couleur }}
    >
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center overflow-hidden px-1 text-center text-[clamp(8px,1.1vw,12px)] font-bold leading-tight">
        <span className="max-w-full truncate">{ZONES[zone.type].libelle}</span>
        {zone.type === "signature" && <span className="max-w-full truncate font-medium">{nom}</span>}
      </span>
      {choisie && (
        <>
          <button
            type="button"
            aria-label="Retirer cette zone"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onRetirer}
            className="absolute -right-3 -top-3 grid size-6 place-items-center rounded-full bg-danger-500 text-sm font-bold leading-none text-white shadow"
          >
            ×
          </button>
          <span
            aria-hidden
            onPointerDown={(e) => saisir(e, true)}
            onPointerMove={bouger}
            onPointerUp={lacher}
            onPointerCancel={lacher}
            className="absolute -bottom-2 -right-2 size-4 cursor-nwse-resize touch-none rounded-full border-2 border-white shadow"
            style={{ background: couleur }}
          />
        </>
      )}
    </div>
  );
}

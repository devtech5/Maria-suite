"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { PadSignature } from "@/components/pv/signature";
import { saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { ouvrirDocumentASigner, refuserDocument, signerDocument, type Cle } from "@/modules/documents/signatures/actions-signataire";
import type { Empechement, Seuil, VueSignataire } from "@/modules/documents/signatures/donnees";
import { initiales, verifierSaisie, ZONES, type ModeTrace, type Zone } from "@/modules/documents/signatures/regles";

import { Marque, MarquesDePage, styleZone, TexteZone } from "./marque";
import { PagesPdf } from "./pages-pdf";

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Abidjan" });
const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Africa/Abidjan" });

const AVIS: Record<Empechement, { titre: string; texte: string }> = {
  signe: { titre: "Vous avez signé", texte: "Votre signature est enregistrée. L'exemplaire complet s'ouvrira ici, à cette même adresse, dès que tous auront signé." },
  terminee: { titre: "Signé par tous", texte: "Voici l'exemplaire signé, avec son certificat de preuve en dernières pages. Gardez-en une copie." },
  refuse: { titre: "Vous avez refusé de signer", texte: "Votre motif a été transmis au demandeur. La demande est close." },
  expiree: { titre: "La date limite est passée", texte: "Demandez à la personne qui vous a écrit de la reporter : ce lien remarchera aussitôt." },
  annulee: { titre: "Demande annulée", texte: "Le demandeur a annulé cette demande : il n'y a plus rien à signer." },
  refusee: { titre: "Demande close", texte: "Un autre signataire a refusé de signer. Il n'y a plus rien à faire de votre côté." },
  attente: { titre: "Ce n'est pas encore votre tour", texte: "Vous serez prévenu dès que les signataires précédents auront signé." },
};

/**
 * L'écran du signataire, le même pour un collaborateur et pour un prestataire
 * arrivé par son lien : lire le document, toucher ses zones, signer au doigt.
 */
export function EcranSignature({ cle, seuil }: { cle: Cle; seuil: Seuil }) {
  const [code, setCode] = useState("");
  const [vue, setVue] = useState<VueSignataire | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const acces: Cle = "jeton" in cle ? { jeton: cle.jeton, code } : cle;

  const ouvrir = () =>
    demarrer(async () => {
      setErreur(null);
      const r = await ouvrirDocumentASigner(acces);
      if (r.ok) setVue(r.vue);
      else setErreur(r.message);
    });

  // Sans code, le document s'ouvre de lui-même, une seule fois.
  const lance = useRef(false);
  useEffect(() => {
    if (seuil.codeRequis || lance.current) return;
    lance.current = true;
    ouvrir();
  });

  if (!vue) {
    return (
      <div className="mx-auto w-full max-w-md rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-6">
        <h1 className="text-xl font-bold">Bonjour {seuil.nom}</h1>
        <p className="mt-2 text-[var(--encre-douce)]">
          {seuil.demandeur}, de {seuil.entreprise}, vous demande de signer un document.
        </p>
        {seuil.codeRequis ? (
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              ouvrir();
            }}
          >
            <label className="block">
              <span className="text-sm font-medium">Code de sécurité à six chiffres</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                className="chiffres mt-2 h-touche w-full rounded-xl border border-[var(--filet)] bg-[var(--fond)] text-center text-2xl font-bold tracking-[0.4em] outline-none focus:border-marque-500"
              />
            </label>
            <p className="mt-2 text-sm text-[var(--encre-faible)]">Il vous est donné de vive voix par la personne qui vous a écrit.</p>
            <button type="submit" disabled={enCours || code.length !== 6} className="mt-4 h-touche w-full rounded-xl bg-marque-600 text-base font-semibold text-white disabled:opacity-50">
              {enCours ? "Vérification…" : "Ouvrir le document"}
            </button>
          </form>
        ) : (
          !erreur && <p className="mt-5 text-sm text-[var(--encre-faible)]">Ouverture du document…</p>
        )}
        {erreur && (
          <p role="alert" className="mt-4 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
            {erreur}
          </p>
        )}
      </div>
    );
  }

  if (vue.empechement) {
    const avis = AVIS[vue.empechement];
    return (
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-5 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-6">
          <p className="chiffres text-xs text-[var(--encre-faible)]">{vue.reference}</p>
          <h1 className="mt-1 text-xl font-bold">{avis.titre}</h1>
          <p className="mt-2 text-[var(--encre-douce)]">{avis.texte}</p>
          {vue.empechement === "terminee" && vue.url && (
            <a href={`${vue.url}&telecharger=1`} download={`${vue.reference}-signe.pdf`} className="mt-4 inline-flex h-touche items-center rounded-xl bg-marque-600 px-5 text-base font-semibold text-white">
              Télécharger mon exemplaire
            </a>
          )}
        </div>
        {vue.url && <PagesPdf url={vue.url} calque={(page) => <MarquesDePage marques={vue.marques} page={page} />} />}
      </div>
    );
  }

  return <Remplir key={vue.reference} vue={vue} url={vue.url} acces={acces} parCompte={!("jeton" in cle)} onFini={ouvrir} />;
}

interface Pose {
  mode: ModeTrace;
  signature: string;
  paraphe: string | null;
}

function Remplir({ vue, url, acces, parCompte, onFini }: { vue: VueSignataire; url: string | null; acces: Cle; parCompte: boolean; onFini: () => void }) {
  const avecParaphe = vue.zones.some((z) => z.type === "paraphe");
  const [pose, setPose] = useState<Pose | null>(null);
  const [garder, setGarder] = useState(parCompte);
  const [mentions, setMentions] = useState<Record<string, string>>({});
  const [fenetre, setFenetre] = useState(false);
  const [accord, setAccord] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const faite = (z: Zone) => (z.type === "signature" || z.type === "paraphe" ? pose !== null : z.type === "mention" ? Boolean(mentions[z.id]?.trim()) : true);
  const reste = vue.zones.filter((z) => !faite(z));

  const mention = async (z: Zone) => {
    const texte = await saisir({ titre: "Écrivez la mention", libelle: "Mention", valeur: mentions[z.id] ?? "Lu et approuvé", minimum: 1, maximum: 120, action: "Poser" });
    if (texte !== null) setMentions((m) => ({ ...m, [z.id]: texte }));
  };
  const toucher = (z: Zone) => {
    if (z.type === "mention") void mention(z);
    else if (z.type === "signature" || z.type === "paraphe") setFenetre(true);
  };
  const suivante = () => {
    const z = reste[0];
    if (!z) return;
    document.getElementById(`zone-${z.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    toucher(z);
  };

  const signer = () =>
    demarrer(async () => {
      if (!pose) return;
      setErreur(null);
      const r = await signerDocument(acces, { ...pose, mentions, accord: accord as true, garder: garder && parCompte });
      if (r.ok) onFini();
      else setErreur(r.message);
    });
  const refuser = async () => {
    const motif = await saisir({ titre: "Refuser de signer", detail: "La demande s'arrête pour tous les signataires, et votre motif est transmis au demandeur.", libelle: "Motif", minimum: 3, maximum: 500, action: "Refuser" });
    if (motif === null) return;
    demarrer(async () => {
      setErreur(null);
      const r = await refuserDocument(acces, motif);
      if (r.ok) onFini();
      else setErreur(r.message);
    });
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-5 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-5">
        <p className="chiffres text-xs text-[var(--encre-faible)]">{vue.reference}</p>
        <h1 className="mt-1 text-xl font-bold">{vue.document}</h1>
        <p className="mt-1 text-sm text-[var(--encre-douce)]">
          {vue.demandeur}, de {vue.entreprise}, vous demande de signer avant le {JOUR.format(new Date(vue.expireLe))}.
        </p>
        {vue.message && <p className="mt-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">{vue.message}</p>}
      </div>

      {url && (
        <PagesPdf
          url={url}
          calque={(page) => (
            <>
              <MarquesDePage marques={vue.marques} page={page} />
              {vue.zones
                .filter((z) => z.page === page)
                .map((z) => (
                  <ZoneARemplir key={z.id} zone={z} vue={vue} pose={pose} mention={mentions[z.id]} faite={faite(z)} onClick={() => toucher(z)} />
                ))}
            </>
          )}
        />
      )}

      <div className={`sticky ${parCompte ? "-bottom-4 lg:-bottom-6" : "bottom-0"} z-20 -mx-4 mt-5 border-t border-[var(--filet)] bg-[var(--surface)] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:mx-0 sm:rounded-t-2xl sm:border-x`}>
        {reste.length > 0 ? (
          <button type="button" onClick={suivante} className="h-touche w-full rounded-xl bg-marque-600 text-base font-semibold text-white">
            {pose === null ? "Signer" : `Continuer (${reste.length} restant${reste.length > 1 ? "s" : ""})`}
          </button>
        ) : (
          <>
            <label className="mb-3 flex items-start gap-3 text-sm">
              <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} className="mt-0.5 size-5 shrink-0" />
              <span>J&apos;ai lu ce document et j&apos;accepte de le signer électroniquement. La date, l&apos;adresse et l&apos;appareil sont enregistrés comme preuve.</span>
            </label>
            <button type="button" disabled={!accord || enCours} onClick={signer} className="h-touche w-full rounded-xl bg-valide-500 text-base font-semibold text-white disabled:opacity-50">
              {enCours ? "Enregistrement…" : "Valider ma signature"}
            </button>
          </>
        )}
        {erreur && (
          <p role="alert" className="mt-3 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
            {erreur}
          </p>
        )}
        <button type="button" disabled={enCours} onClick={refuser} className="mt-1 h-10 w-full text-sm font-semibold text-[var(--encre-douce)] hover:underline">
          Refuser de signer
        </button>
      </div>

      <Fenetre ouverte={fenetre} titre="Votre signature" onFermer={() => setFenetre(false)} retenir>
        {fenetre && (
          <SaisirSignature
            nom={vue.nom}
            gardee={vue.gardee}
            avecParaphe={avecParaphe}
            proposerGarder={parCompte}
            garder={garder}
            onGarder={setGarder}
            onValider={(p) => {
              setPose(p);
              setFenetre(false);
            }}
          />
        )}
      </Fenetre>
    </div>
  );
}

function ZoneARemplir({ zone, vue, pose, mention, faite, onClick }: { zone: Zone; vue: VueSignataire; pose: Pose | null; mention?: string; faite: boolean; onClick: () => void }) {
  const auto = zone.type === "date" ? JOUR_COURT.format(new Date()) : zone.type === "nom" ? [vue.nom, vue.fonction].filter(Boolean).join(", ") : null;
  if (auto !== null) {
    return (
      <div id={`zone-${zone.id}`} className="absolute" style={styleZone(zone)}>
        <TexteZone texte={auto} />
      </div>
    );
  }
  const valeur = zone.type === "signature" ? pose?.signature : zone.type === "paraphe" ? pose?.paraphe : null;
  return (
    <button
      id={`zone-${zone.id}`}
      type="button"
      onClick={onClick}
      aria-label={`${ZONES[zone.type].libelle}${faite ? ", rempli, toucher pour changer" : ", à remplir"}`}
      className={`absolute scroll-my-40 rounded-sm ${faite ? "outline outline-1 outline-valide-500/50" : "border-2 border-or bg-or/25"}`}
      style={styleZone(zone)}
    >
      {pose && valeur ? (
        <Marque mode={pose.mode} valeur={valeur} />
      ) : mention ? (
        <TexteZone texte={mention} />
      ) : (
        <span className="absolute inset-0 grid place-items-center overflow-hidden text-[clamp(8px,2.4vw,14px)] font-bold text-[#0f2236]">{zone.type === "signature" ? "Signer ici" : ZONES[zone.type].libelle}</span>
      )}
    </button>
  );
}

type Facon = "gardee" | ModeTrace;
const LIBELLE_FACON: Record<Facon, string> = { gardee: "Ma signature", dessinee: "Dessiner", tapee: "Taper" };

function SaisirSignature({
  nom,
  gardee,
  avecParaphe,
  proposerGarder,
  garder,
  onGarder,
  onValider,
}: {
  nom: string;
  gardee: VueSignataire["gardee"];
  avecParaphe: boolean;
  proposerGarder: boolean;
  garder: boolean;
  onGarder: (v: boolean) => void;
  onValider: (p: Pose) => void;
}) {
  const [facon, setFacon] = useState<Facon>(gardee ? "gardee" : "dessinee");
  const [trace, setTrace] = useState("");
  const [traceParaphe, setTraceParaphe] = useState("");
  const [tape, setTape] = useState(nom);
  const [tapeParaphe, setTapeParaphe] = useState(initiales(nom));
  const [erreur, setErreur] = useState<string | null>(null);
  const facons: Facon[] = gardee ? ["gardee", "dessinee", "tapee"] : ["dessinee", "tapee"];
  // Une signature gardée sans paraphe : il se dessine cette fois-ci, et se garde avec elle.
  const parapheADessiner = avecParaphe && (facon === "dessinee" || (facon === "gardee" && !gardee?.paraphe));

  const valider = () => {
    const p: Pose =
      facon === "tapee"
        ? { mode: "tapee", signature: tape, paraphe: avecParaphe ? tapeParaphe : null }
        : { mode: "dessinee", signature: facon === "gardee" ? gardee!.signature : trace, paraphe: avecParaphe ? (parapheADessiner ? traceParaphe : gardee!.paraphe) : null };
    const v = verifierSaisie({ ...p, mentions: {} }, avecParaphe ? [{ id: "paraphe", type: "paraphe" }] : []);
    if (!v.ok) return setErreur(v.message);
    onValider({ mode: v.valeur.mode, signature: v.valeur.signature, paraphe: v.valeur.paraphe });
  };

  return (
    <div className="flex flex-1 flex-col px-5 py-4">
      <div role="tablist" aria-label="Façon de signer" className="mb-4 flex gap-1 rounded-lg bg-[var(--surface-creuse)] p-1">
        {facons.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={facon === f}
            onClick={() => {
              setFacon(f);
              setErreur(null);
            }}
            className={`h-10 flex-1 rounded-md text-sm font-semibold ${facon === f ? "bg-[var(--surface)] shadow-sm" : "text-[var(--encre-douce)]"}`}
          >
            {LIBELLE_FACON[f]}
          </button>
        ))}
      </div>

      {facon === "gardee" && gardee && (
        <div className="h-40 rounded-xl border border-[var(--filet)] bg-white p-4">
          <Marque mode="dessinee" valeur={gardee.signature} />
        </div>
      )}
      {facon === "dessinee" && (
        <>
          <p className="mb-2 text-sm text-[var(--encre-douce)]">Signez avec le doigt dans le cadre. Sur ordinateur, à la souris.</p>
          <PadSignature onChange={setTrace} />
        </>
      )}
      {facon === "tapee" && (
        <>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Votre nom</span>
            <input value={tape} onChange={(e) => setTape(e.target.value)} maxLength={60} className={CLASSE_CHAMP} />
          </label>
          <div className="mt-3 h-24 rounded-xl border border-[var(--filet)] bg-white p-3">{tape.trim() && <Marque mode="tapee" valeur={tape} />}</div>
        </>
      )}

      {parapheADessiner && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">Votre paraphe (initiales)</p>
          <div className="max-w-xs">
            <PadSignature onChange={setTraceParaphe} />
          </div>
        </div>
      )}
      {avecParaphe && facon === "tapee" && (
        <label className="mt-4 block max-w-40">
          <span className="mb-1.5 block text-sm font-medium">Paraphe (initiales)</span>
          <input value={tapeParaphe} onChange={(e) => setTapeParaphe(e.target.value)} maxLength={8} className={CLASSE_CHAMP} />
        </label>
      )}

      {proposerGarder && facon !== "tapee" && (
        <label className="mt-4 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={garder} onChange={(e) => onGarder(e.target.checked)} className="mt-0.5 size-5 shrink-0" />
          <span>Garder ma signature pour les prochains documents. Vous seul pouvez l&apos;utiliser.</span>
        </label>
      )}
      {erreur && (
        <p role="alert" className="mt-4 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
          {erreur}
        </p>
      )}
      <button type="button" onClick={valider} className="mt-5 h-touche w-full shrink-0 rounded-xl bg-marque-600 text-base font-semibold text-white">
        Poser ma signature
      </button>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { avertir, confirmer } from "@/components/ui/dialogues";
import { envoyerVisite, garderBrouillon, garderPhoto, lireBrouillon, lirePhoto, oublierBrouillon, retirerPhoto, tenirVisite } from "@/lib/hors-ligne/brouillons-visite";
import type { ChoixVisiteLocal } from "@/lib/hors-ligne/instantane";
import { newId } from "@/lib/ids";
import { reduirePhoto } from "@/lib/photo";
import { PHOTOS_VISITE_MAX, completerTravaux, manques, type DonneesVisite } from "@/modules/projets/visites-regles";

import { EtapeAvis, EtapeChiffres, EtapeConstats, EtapeSite, EtapeSuites, type PropsEtape } from "./etapes";

const ETAPES = {
  court: [
    { titre: "Le site", Vues: [EtapeSite] },
    { titre: "Constats et photos", Vues: [EtapeConstats] },
    { titre: "À faire et avis", Vues: [EtapeSuites, EtapeAvis] },
  ],
  complet: [
    { titre: "Le site", Vues: [EtapeSite] },
    { titre: "Constats et photos", Vues: [EtapeConstats] },
    { titre: "Les chiffres", Vues: [EtapeChiffres] },
    { titre: "À faire et pièces", Vues: [EtapeSuites] },
    { titre: "Avis et conclusion", Vues: [EtapeAvis] },
  ],
} as const;

type Etat = { genre: "neutre" | "ok" | "alerte" | "erreur"; texte: string };

const BOUTON = "h-cible flex-1 rounded-lg px-4 text-sm font-semibold disabled:opacity-50 sm:flex-none";
const SECOND = `${BOUTON} border border-[var(--filet)] bg-[var(--surface)] hover:bg-[var(--surface-creuse)]`;

export interface PropsEditeur {
  id: string;
  initiales: DonneesVisite;
  /** Version au serveur ; nulle pour un rapport neuf. */
  version: number | null;
  choix: ChoixVisiteLocal;
  aujourdhui: string;
  /** Le relecteur corrige un rapport déjà transmis : il n'y a rien à transmettre. */
  relecture?: boolean;
  /** Adresses des photos déjà au serveur ; absente sans réseau. */
  signer?: () => Promise<Record<string, string>>;
  /** Rapport terminé (transmis, corrigé, ou mis en attente du réseau), ou écran quitté. */
  onFin: (issue: "transmis" | "enregistre" | "en_attente" | "quitte") => void;
}

/**
 * Saisie d'un rapport de visite, étape par étape, au téléphone.
 *
 * Chaque frappe se garde sur l'appareil, chiffrée ; chaque changement
 * d'étape part au serveur quand le réseau est là. Le même écran sert en ligne
 * et hors ligne.
 */
export function EditeurVisite({ id, initiales, version: versionInitiale, choix, aujourdhui, relecture = false, signer, onFin }: PropsEditeur) {
  const [d, setD] = useState(initiales);
  const [etape, setEtape] = useState(0);
  const [pret, setPret] = useState(false);
  const [apercus, setApercus] = useState<Record<string, string>>({});
  const [etat, setEtat] = useState<Etat>({ genre: "neutre", texte: "" });
  const [enCours, setEnCours] = useState(false);
  const [reste, setReste] = useState<string[]>([]);

  const courant = useRef(initiales);
  const version = useRef(versionInitiale);
  /** Ce que l'écran a de plus que le serveur. */
  const modifie = useRef(false);
  const gardeSurAppareil = useRef(false);
  const images = useRef(new Map<string, Blob>());
  const adresses = useRef<string[]>([]);
  const haut = useRef<HTMLDivElement>(null);

  const montrer = useCallback((photoId: string, image: Blob) => {
    const url = URL.createObjectURL(image);
    adresses.current.push(url);
    setApercus((a) => ({ ...a, [photoId]: url }));
  }, []);

  const garder = useCallback(
    async (extra: { synchronise?: boolean; transmettre?: boolean } = {}) => {
      const ok = await garderBrouillon({
        id,
        version: version.current,
        donnees: courant.current,
        modifieLe: new Date().toISOString(),
        synchronise: extra.synchronise ?? false,
        transmettre: extra.transmettre ?? false,
        message: "",
        conflit: false,
      });
      gardeSurAppareil.current = ok;
      return ok;
    },
    [id],
  );

  // À l'ouverture : ce que l'appareil a gardé et que le serveur n'a pas l'emporte.
  useEffect(() => {
    const lacher = tenirVisite(id);
    let monte = true;
    const urls = adresses.current;
    void (async () => {
      const local = await lireBrouillon(id);
      if (!monte) return;
      if (local && !local.synchronise) {
        courant.current = local.donnees;
        version.current = local.version;
        modifie.current = true;
        gardeSurAppareil.current = true;
        setD(local.donnees);
        setEtat(local.message ? { genre: "erreur", texte: local.message } : { genre: "alerte", texte: "Saisie reprise de cet appareil, pas encore envoyée." });
      }
      setPret(true);
      const [signees] = await Promise.all([signer?.().catch(() => ({}) as Record<string, string>)]);
      for (const p of courant.current.photos) {
        const image = await lirePhoto(p.id);
        if (!monte) return;
        if (image) montrer(p.id, image);
        else if (signees?.[p.id]) setApercus((a) => ({ ...a, [p.id]: signees[p.id] }));
      }
    })();
    return () => {
      monte = false;
      lacher();
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, [id, montrer, signer]);

  // Fermer l'onglet ne perd rien si l'appareil a gardé la saisie ; sinon on prévient.
  useEffect(() => {
    const avant = (e: BeforeUnloadEvent) => {
      if (modifie.current && !gardeSurAppareil.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", avant);
    return () => window.removeEventListener("beforeunload", avant);
  }, []);

  const minuterie = useRef(0);
  const changer = useCallback<PropsEtape["changer"]>(
    (geste) => {
      courant.current = { ...courant.current, ...(typeof geste === "function" ? geste(courant.current) : geste) };
      modifie.current = true;
      setD(courant.current);
      setReste([]);
      window.clearTimeout(minuterie.current);
      minuterie.current = window.setTimeout(async () => {
        if (await garder()) setEtat({ genre: "neutre", texte: "Gardé sur l'appareil." });
      }, 600);
    },
    [garder],
  );

  const ajouterPhotos = useCallback<PropsEtape["ajouterPhotos"]>(
    async (fichiers, constatId) => {
      for (const f of fichiers) {
        if (courant.current.photos.length >= PHOTOS_VISITE_MAX) {
          await avertir(`${PHOTOS_VISITE_MAX} photos au plus par rapport.`);
          return;
        }
        try {
          const image = await reduirePhoto(f);
          const photoId = newId();
          images.current.set(photoId, image);
          await garderPhoto(id, photoId, image);
          montrer(photoId, image);
          changer((x) => ({ photos: [...x.photos, { id: photoId, constatId, legende: "" }] }));
        } catch {
          await avertir("Cette photo ne se lit pas. Reprenez-la, ou choisissez-en une autre.");
        }
      }
    },
    [changer, id, montrer],
  );

  const retirerUnePhoto = useCallback<PropsEtape["retirerPhoto"]>(
    async (photoId) => {
      if (!(await confirmer("Retirer cette photo du rapport ?"))) return;
      images.current.delete(photoId);
      await retirerPhoto(photoId);
      changer((x) => ({ photos: x.photos.filter((p) => p.id !== photoId) }));
    },
    [changer],
  );

  /** Envoie au serveur. Rend vrai si la suite peut avancer : envoyé, ou gardé faute de réseau. */
  const envoyer = async (transmettre: boolean, forcer = false): Promise<"envoye" | "garde" | "non"> => {
    window.clearTimeout(minuterie.current);
    const envoyees = courant.current;
    const surAppareil = await garder({ transmettre });
    setEnCours(true);
    const r = await envoyerVisite(
      { id, version: version.current, donnees: envoyees },
      { transmettre, forcer, photo: (p) => images.current.get(p), avancee: (i, n) => setEtat({ genre: "neutre", texte: `Envoi de la photo ${i + 1} sur ${n}…` }) },
    );
    setEnCours(false);

    if (r.issue === "hors_ligne") {
      setEtat(surAppareil ? { genre: "alerte", texte: "Pas de réseau : gardé sur l'appareil, envoyé dès qu'il revient." } : { genre: "erreur", texte: "Pas de réseau, et cet appareil ne peut rien garder. Ne fermez pas cette page." });
      return surAppareil ? "garde" : "non";
    }
    version.current = r.version;
    if (r.issue === "conflit") {
      if (await confirmer("Remplacer la version enregistrée par la vôtre ? Ce rapport a été modifié depuis un autre appareil ; ces changements seront perdus.", { action: "Garder la mienne", danger: true })) return envoyer(transmettre, true);
      setEtat({ genre: "erreur", texte: r.message });
      return "non";
    }
    if (r.issue === "refus" || r.issue === "reessayer") {
      await garder();
      setEtat({ genre: "erreur", texte: r.message });
      return "non";
    }
    if (r.issue === "transmis") {
      modifie.current = false;
      await oublierBrouillon(id);
      return "envoye";
    }
    // Une frappe pendant l'envoi reste à envoyer.
    modifie.current = courant.current !== envoyees;
    if (modifie.current) await garder();
    else await garder({ synchronise: true });
    setEtat({ genre: "ok", texte: "Enregistré." });
    return "envoye";
  };

  const etapes = ETAPES[d.modele];
  const rang = Math.min(etape, etapes.length - 1);
  const derniere = rang === etapes.length - 1;

  const aller = async (vers: number) => {
    if (vers > rang) changer((x) => ({ travaux: completerTravaux(x, newId) }));
    setEtape(vers);
    haut.current?.scrollIntoView({ block: "start" });
    await envoyer(false);
  };

  const terminer = async () => {
    changer((x) => ({ travaux: completerTravaux(x, newId) }));
    const m = manques(courant.current, aujourdhui);
    setReste(m);
    if (m.length > 0) return;
    const r = await envoyer(!relecture);
    if (r === "non") return;
    if (relecture && r === "envoye") await oublierBrouillon(id);
    onFin(r === "garde" ? "en_attente" : relecture ? "enregistre" : "transmis");
  };

  const quitter = async () => {
    const r = modifie.current ? await envoyer(false) : "envoye";
    if (r === "non" && !gardeSurAppareil.current && !(await confirmer("Quitter sans enregistrer ? La saisie sera perdue.", { action: "Quitter", danger: true }))) return;
    onFin("quitte");
  };

  if (!pret) return <p className="py-10 text-center text-sm text-[var(--encre-douce)]">Ouverture du rapport…</p>;

  const props: PropsEtape = { d, changer, choix, apercus, ajouterPhotos, retirerPhoto: retirerUnePhoto, aujourdhui };

  return (
    <div ref={haut} className="mx-auto max-w-2xl scroll-mt-20 pb-4">
      <div className="mb-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold">{etapes[rang].titre}</h2>
          <span className="shrink-0 text-xs text-[var(--encre-faible)]">
            Étape {rang + 1} sur {etapes.length}
          </span>
        </div>
        <ol className="mt-2 flex gap-1.5">
          {etapes.map((e, i) => (
            <li key={e.titre} className="flex-1">
              <button type="button" disabled={enCours} onClick={() => i !== rang && void aller(i)} aria-label={`Étape ${i + 1} : ${e.titre}`} aria-current={i === rang ? "step" : undefined} className="block w-full py-2">
                <span className={`block h-1.5 rounded-full ${i <= rang ? "bg-or" : "bg-[var(--filet)]"}`} />
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="space-y-5">
        {etapes[rang].Vues.map((Vue, i) => (
          <Vue key={i} {...props} />
        ))}
      </div>

      {reste.length > 0 && (
        <div role="alert" className="mt-5 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger-600">
          <p className="font-semibold">Avant de {relecture ? "l'enregistrer" : "transmettre"} :</p>
          <ul className="mt-1 list-disc pl-5">
            {reste.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="sticky bottom-0 z-10 -mx-3 mt-6 border-t border-[var(--filet)] bg-[var(--fond)] px-3 py-3 sm:mx-0 sm:px-0">
        {etat.texte && (
          <p role="status" className={`mb-2 text-xs ${{ neutre: "text-[var(--encre-faible)]", ok: "text-valide-600", alerte: "text-alerte-600", erreur: "font-semibold text-danger-600" }[etat.genre]}`}>
            {etat.texte}
          </p>
        )}
        <div className="flex gap-2 sm:justify-between">
          <button type="button" disabled={enCours} onClick={() => void (rang === 0 ? quitter() : aller(rang - 1))} className={SECOND}>
            {rang === 0 ? "Quitter" : "Retour"}
          </button>
          <button type="button" disabled={enCours} onClick={() => void (derniere ? terminer() : aller(rang + 1))} className={`${BOUTON} bg-marque-600 text-white hover:bg-marque-700`}>
            {enCours ? "Envoi…" : !derniere ? "Continuer" : relecture ? "Enregistrer la correction" : "Transmettre"}
          </button>
        </div>
      </div>
    </div>
  );
}

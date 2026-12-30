"use client";

import { useCallback, useEffect, useState } from "react";

import { CLASSE_CHAMP } from "@/components/ui/primitives";
import {
  compteursFile,
  deverrouiller,
  ESSAIS_MAX,
  etatCoffre,
  EVENEMENT,
  lireInstantane,
  saisiesLocales,
  type EtatCoffre,
  type SaisieLocale,
} from "@/lib/hors-ligne/base-locale";
import type { Instantane } from "@/lib/hors-ligne/instantane";
import { heuresRestantes, libelleEtat } from "@/lib/hors-ligne/regles";
import { synchroniser } from "@/lib/hors-ligne/synchro";

import { OngletChantiers } from "./chantiers";
import { OngletVisites } from "./visites";
import { OngletAnnuaire, OngletBons, OngletFile, OngletTaches } from "./autres";
import { nomApplication } from "@/lib/reglages";

type Onglet = "chantiers" | "visites" | "taches" | "bons" | "annuaire" | "file";

export interface DonneesEcran {
  inst: Instantane;
  saisies: SaisieLocale[];
}

const CLASSE_BOUTON =
  "flex h-10 items-center justify-center rounded-xl bg-marque-600 px-4 text-sm font-bold text-white hover:bg-marque-700 disabled:opacity-50";

/**
 * Écran hors ligne : ce que le compte a emporté sur l'appareil, et les
 * saisies qu'il peut y faire sans réseau.
 *
 * Servi par le service worker quand une page ne peut pas se charger. Le HTML
 * ne porte AUCUNE donnée : tout se lit dans la base locale chiffrée, après
 * déverrouillage par le mot de passe si l'appareil est resté inactif.
 */
export function EcranHorsLigne() {
  const [coffre, setCoffre] = useState<EtatCoffre | null | undefined>(undefined);
  const [donnees, setDonnees] = useState<DonneesEcran | null>(null);
  /** Saisies et rapports de visite ensemble. */
  const [compte, setCompte] = useState({ aEnvoyer: 0, aRevoir: 0 });
  const [enLigne, setEnLigne] = useState(true);
  const [onglet, setOnglet] = useState<Onglet>("chantiers");
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [maintenant, setMaintenant] = useState(0);

  const recharger = useCallback(async () => {
    setEnLigne(navigator.onLine);
    setMaintenant(Date.now());
    const c = await etatCoffre().catch(() => null);
    setCoffre(c);
    setCompte(await compteursFile().catch(() => ({ aEnvoyer: 0, aRevoir: 0 })));
    if (c?.ouvert && !c.echu) {
      const [inst, saisies] = await Promise.all([lireInstantane(), saisiesLocales()]);
      setDonnees(inst ? { inst, saisies } : null);
    } else {
      setDonnees(null);
    }
  }, []);

  const synchro = useCallback(async () => {
    setEnCours(true);
    const b = await synchroniser();
    setMessage(b.message);
    setEnCours(false);
    await recharger();
  }, [recharger]);

  useEffect(() => {
    const premier = window.setTimeout(() => void recharger(), 0);
    const auRetour = () => {
      setEnLigne(true);
      void synchro();
    };
    const horsLigne = () => setEnLigne(false);
    window.addEventListener("online", auRetour);
    window.addEventListener("offline", horsLigne);
    window.addEventListener(EVENEMENT, recharger);
    return () => {
      window.clearTimeout(premier);
      window.removeEventListener("online", auRetour);
      window.removeEventListener("offline", horsLigne);
      window.removeEventListener(EVENEMENT, recharger);
    };
  }, [recharger, synchro]);

  if (coffre === undefined) return <Cadre enLigne={enLigne}>Ouverture des données de l&apos;appareil…</Cadre>;

  if (coffre === null) {
    return (
      <Cadre enLigne={enLigne}>
        <h1 className="text-lg font-bold">Pas de connexion</h1>
        <p className="mt-2 text-sm text-[var(--encre-douce)]">
          Cet appareil n&apos;est pas encore prêt pour le travail hors ligne. Avec le réseau, connectez-vous une fois à {nomApplication()} : vos
          chantiers, tâches et contacts seront alors gardés sur l&apos;appareil, chiffrés.
        </p>
        <a href="/connexion" className={`${CLASSE_BOUTON} mt-5`}>
          Se connecter
        </a>
      </Cadre>
    );
  }

  if (coffre.echu) {
    return (
      <Cadre enLigne={enLigne}>
        <h1 className="text-lg font-bold">Réseau nécessaire</h1>
        <p className="mt-2 text-sm text-[var(--encre-douce)]">
          Plus de 72 heures sans contact avec le serveur : pour la sécurité du compte, les données de l&apos;appareil ne s&apos;ouvrent plus
          hors ligne. Vos saisies non envoyées sont gardées ; elles partiront à votre prochaine connexion avec le réseau.
        </p>
        <a href="/connexion" className={`${CLASSE_BOUTON} mt-5`}>
          Se connecter
        </a>
      </Cadre>
    );
  }

  if (!coffre.ouvert) return <Deverrouillage email={coffre.email} enLigne={enLigne} apres={recharger} />;

  const aEnvoyer = donnees?.saisies.filter((s) => s.etat === "a_envoyer").length ?? 0;
  const aRevoir = donnees?.saisies.filter((s) => s.etat !== "a_envoyer").length ?? 0;
  const inst = donnees?.inst;
  const onglets: { cle: Onglet; libelle: string; visible: boolean }[] = [
    { cle: "chantiers", libelle: "Chantiers", visible: (inst?.chantiers.length ?? 0) > 0 },
    { cle: "visites", libelle: "Visites", visible: Boolean(inst?.visites) },
    { cle: "taches", libelle: "Tâches", visible: Boolean(inst?.taches) },
    { cle: "bons", libelle: "Bons de caisse", visible: Boolean(inst?.bons) },
    { cle: "annuaire", libelle: "Annuaire", visible: Boolean(inst?.annuaire) },
    { cle: "file", libelle: aEnvoyer + aRevoir > 0 ? `À envoyer (${aEnvoyer + aRevoir})` : "À envoyer", visible: true },
  ];
  const visibles = onglets.filter((o) => o.visible);
  const courant = visibles.some((o) => o.cle === onglet) ? onglet : visibles[0].cle;

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 pb-10 pt-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--encre-faible)]">{inst?.compte.entreprise ?? nomApplication()}</p>
          <h1 className="text-xl font-bold tracking-tight">Mode hors ligne</h1>
          <p className="mt-0.5 flex items-center gap-2 text-sm text-[var(--encre-douce)]">
            <span className={`size-2.5 rounded-full ${enLigne ? "bg-valide-500" : "bg-danger-500"}`} />
            {libelleEtat(enLigne, compte.aEnvoyer, compte.aRevoir)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!enLigne || enCours} onClick={() => void synchro()} className={CLASSE_BOUTON}>
            {enCours ? "Synchronisation…" : "Synchroniser les données"}
          </button>
          {enLigne && (
            <a href="/accueil" className="flex h-10 items-center rounded-xl border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Retour à l&apos;application
            </a>
          )}
        </div>
      </header>

      {message && (
        <p role="status" className="mt-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
          {message}
        </p>
      )}

      {!inst ? (
        <p className="mt-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-6 text-sm text-[var(--encre-douce)]">
          Aucune donnée sur cet appareil pour l&apos;instant. Synchronisez une fois avec le réseau pour emporter vos chantiers, tâches et
          contacts.
        </p>
      ) : (
        <>
          <p className="mt-2 text-xs text-[var(--encre-faible)]">
            Données du {new Date(inst.genereLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })} · hors ligne possible
            encore {heuresRestantes(coffre.derniereValidation, maintenant)} h
          </p>
          <nav className="-mx-4 mt-4 flex gap-1 overflow-x-auto border-b border-[var(--filet)] px-4" aria-label="Rubriques">
            {visibles.map((o) => (
              <button
                key={o.cle}
                type="button"
                onClick={() => setOnglet(o.cle)}
                aria-current={courant === o.cle ? "page" : undefined}
                className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${
                  courant === o.cle ? "border-marque-600 text-[var(--encre)]" : "border-transparent text-[var(--encre-faible)]"
                }`}
              >
                {o.libelle}
              </button>
            ))}
          </nav>
          <div className="mt-4">
            {courant === "chantiers" && <OngletChantiers donnees={donnees!} />}
            {courant === "visites" && <OngletVisites choix={inst.visites!} />}
            {courant === "taches" && <OngletTaches donnees={donnees!} />}
            {courant === "bons" && <OngletBons donnees={donnees!} />}
            {courant === "annuaire" && <OngletAnnuaire donnees={donnees!} />}
            {courant === "file" && <OngletFile donnees={donnees!} visites={compte.aEnvoyer + compte.aRevoir - aEnvoyer - aRevoir} />}
          </div>
        </>
      )}
    </div>
  );
}

function Cadre({ enLigne, children }: { enLigne: boolean; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <main className="w-full max-w-sm rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-6 text-center shadow-sm">
        {/* Image simple, gardée par le service worker : `next/image` passerait par le réseau. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pwa/icone-192.png" alt="" className="mx-auto mb-4 size-16 rounded-2xl" />
        {children}
        <p className="mt-5 flex items-center justify-center gap-2 text-xs text-[var(--encre-faible)]">
          <span className={`size-2 rounded-full ${enLigne ? "bg-valide-500" : "bg-danger-500"}`} />
          {enLigne ? "En ligne" : "Hors ligne"}
        </p>
      </main>
    </div>
  );
}

function Deverrouillage({ email, enLigne, apres }: { email: string; enLigne: boolean; apres: () => Promise<void> }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function envoyer(d: FormData) {
    setEnCours(true);
    const issue = await deverrouiller(String(d.get("motDePasse") ?? ""));
    setEnCours(false);
    if (issue === "ok") return apres();
    if (issue === "refuse") setErreur(`Mot de passe incorrect. Après ${ESSAIS_MAX} essais manqués, les données de l'appareil sont effacées.`);
    else if (issue === "efface") setErreur("Trop d'essais : les données de l'appareil ont été effacées.");
    await apres();
  }

  return (
    <Cadre enLigne={enLigne}>
      <h1 className="text-lg font-bold">Déverrouiller le mode hors ligne</h1>
      <p className="mt-2 text-sm text-[var(--encre-douce)]">
        Saisissez le mot de passe de <strong className="break-all">{email}</strong> pour ouvrir les données gardées sur cet appareil.
      </p>
      <form action={envoyer} className="mt-4 space-y-3 text-left">
        <input type="email" name="email" value={email} readOnly autoComplete="username" className="sr-only" tabIndex={-1} aria-hidden />
        <input name="motDePasse" type="password" required autoFocus autoComplete="current-password" aria-label="Mot de passe" className={CLASSE_CHAMP} />
        {erreur && (
          <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-600">
            {erreur}
          </p>
        )}
        <button type="submit" disabled={enCours} className={`${CLASSE_BOUTON} w-full`}>
          {enCours ? "Vérification…" : "Ouvrir"}
        </button>
      </form>
    </Cadre>
  );
}

"use client";

import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { ajouterSaisie, retirerSaisie, type SaisieLocale } from "@/lib/hors-ligne/base-locale";
import { LIBELLE_MUTATION, type Mutation } from "@/lib/hors-ligne/regles";
import { newId } from "@/lib/ids";

import { CLASSE_BOUTON_PRINCIPAL, CLASSE_BOUTON_SECONDAIRE, CLASSE_CARTE } from "./chantiers";
import type { DonneesEcran } from "./ecran";
import { symboleCourt, symboleDevise } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantOuZero, montantSaisi } from "@/lib/saisie-montant";

const fcfa = (n: number) => `${fmt(n)} ${symboleCourt()}`;

const LIBELLE_STATUT_TACHE: Record<string, string> = { a_faire: "À faire", en_cours: "En cours", terminee: "Terminée" };
const LIBELLE_STATUT_BON: Record<string, string> = { demande: "Demandé", approuve: "Approuvé", rejete: "Refusé", decaisse: "Décaissé", annule: "Annulé" };

// ------------------------------------------------------------------- tâches

export function OngletTaches({ donnees }: { donnees: DonneesEcran }) {
  const taches = donnees.inst.taches ?? [];
  const [retour, setRetour] = useState<string | null>(null);

  // Le geste en attente l'emporte sur le statut connu : il est ce que la personne a fait.
  const statutLocal = (id: string, statut: string) => {
    const gestes = donnees.saisies.filter((s) => s.mutation.type === "tache.geste" && s.mutation.donnees.tacheId === id);
    const dernier = gestes.at(-1)?.mutation as Extract<Mutation, { type: "tache.geste" }> | undefined;
    if (!dernier) return { statut, local: false };
    return { statut: dernier.donnees.geste === "terminer" ? "terminee" : "en_cours", local: true };
  };

  async function geste(tacheId: string, g: "demarrer" | "terminer") {
    const m = await ajouterSaisie({ type: "tache.geste", baseVersion: null, donnees: { tacheId, geste: g } });
    setRetour(m ? "Geste gardé sur l'appareil, à envoyer." : "L'appareil est verrouillé.");
  }

  if (taches.length === 0) return <p className={`${CLASSE_CARTE} text-sm text-[var(--encre-douce)]`}>Aucune tâche ouverte à votre nom.</p>;

  return (
    <div className="space-y-3">
      {retour && (
        <p role="status" className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
          {retour}
        </p>
      )}
      {taches.map((t) => {
        const { statut, local } = statutLocal(t.id, t.statut);
        return (
          <article key={t.id} className={CLASSE_CARTE}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-[var(--encre-faible)]">
                  {t.numero} · de {t.createur}
                  {t.echeance ? ` · pour le ${t.echeance.split("-").reverse().join("/")}` : ""}
                </p>
                <h3 className="font-semibold">{t.titre}</h3>
              </div>
              <span className="flex gap-1">
                <Pastille ton={statut === "terminee" ? "valide" : statut === "en_cours" ? "marque" : "neutre"}>{LIBELLE_STATUT_TACHE[statut] ?? statut}</Pastille>
                {local && <Pastille ton="alerte">À envoyer</Pastille>}
              </span>
            </div>
            {t.description && <p className="mt-2 line-clamp-4 whitespace-pre-line text-sm text-[var(--encre-douce)]">{t.description}</p>}
            {statut !== "terminee" && (
              <div className="mt-3 flex gap-2">
                {statut === "a_faire" && (
                  <button type="button" onClick={() => void geste(t.id, "demarrer")} className={CLASSE_BOUTON_SECONDAIRE}>
                    Démarrer
                  </button>
                )}
                <button type="button" onClick={() => void geste(t.id, "terminer")} className={CLASSE_BOUTON_SECONDAIRE}>
                  Terminer
                </button>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------ bons de caisse

export function OngletBons({ donnees }: { donnees: DonneesEcran }) {
  const bons = donnees.inst.bons!;
  const natures = donnees.inst.libelles.natures;
  const [retour, setRetour] = useState<string | null>(null);
  const [cle, setCle] = useState(0);
  const enFile = donnees.saisies.filter((s) => s.mutation.type === "bon.demander");

  async function demander(d: FormData) {
    const texte = (c: string) => String(d.get(c) ?? "").trim();
    const montant = montantSaisi(texte("montant"));
    if (!montant || montant <= 0 || montant > 999_999_999_999) return setRetour("Indiquez le montant.");
    if (texte("motif").length < 3) return setRetour("Dites à quoi sert la dépense.");
    if (texte("beneficiaire").split(/\s+/).filter(Boolean).length < 2) return setRetour("Indiquez le prénom et le nom du bénéficiaire.");
    const m = await ajouterSaisie({
      type: "bon.demander",
      baseVersion: null,
      donnees: { bonId: newId(), caisseId: texte("caisseId"), nature: texte("nature"), montant: montantEnSaisie(montant), beneficiaire: texte("beneficiaire"), motif: texte("motif") },
    });
    if (!m) return setRetour("L'appareil est verrouillé.");
    setRetour("Demande gardée sur l'appareil. Son numéro sera donné à l'envoi, puis elle attendra son approbation.");
    setCle((c) => c + 1);
  }

  return (
    <div className="space-y-4">
      <section className={CLASSE_CARTE}>
        <h2 className="font-semibold">Demander un bon de caisse</h2>
        {bons.caisses.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--encre-douce)]">Aucune caisse ouverte : la demande se fera en ligne.</p>
        ) : (
          <form key={cle} action={demander} className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Caisse</span>
              <select name="caisseId" required className={CLASSE_CHAMP}>
                {bons.caisses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Nature</span>
              <select name="nature" required className={CLASSE_CHAMP}>
                {natures.map((n) => (
                  <option key={n.cle} value={n.cle}>
                    {n.libelle}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Montant ({symboleDevise()})</span>
              <input name="montant" inputMode={clavierMontant()} required className={CLASSE_CHAMP} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Bénéficiaire (prénom et nom)</span>
              <input name="beneficiaire" required maxLength={120} className={CLASSE_CHAMP} />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-sm font-medium">Motif</span>
              <textarea name="motif" required rows={2} maxLength={500} className={`${CLASSE_CHAMP} h-auto py-2`} />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className={CLASSE_BOUTON_PRINCIPAL}>
                Garder la demande
              </button>
            </div>
          </form>
        )}
        {retour && (
          <p role="status" className="mt-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
            {retour}
          </p>
        )}
      </section>

      <section className={CLASSE_CARTE}>
        <h2 className="font-semibold">Mes bons</h2>
        <ul className="mt-2 divide-y divide-[var(--filet)] text-sm">
          {enFile.map((s) => {
            const d = (s.mutation as Extract<Mutation, { type: "bon.demander" }>).donnees;
            return (
              <li key={s.mutation.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong>En attente de numéro</strong> · {fcfa(montantOuZero(d.montant))} · {d.beneficiaire}
                </span>
                <Pastille ton={s.etat === "a_envoyer" ? "alerte" : "danger"}>{s.etat === "a_envoyer" ? "À envoyer" : "À revoir"}</Pastille>
              </li>
            );
          })}
          {bons.recents.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <strong>{b.numero}</strong> · {fcfa(b.montant)} · {b.beneficiaire}
              </span>
              <Pastille ton={b.statut === "decaisse" ? "valide" : b.statut === "rejete" || b.statut === "annule" ? "danger" : "neutre"}>
                {LIBELLE_STATUT_BON[b.statut] ?? b.statut}
              </Pastille>
            </li>
          ))}
          {enFile.length + bons.recents.length === 0 && <li className="py-2 text-[var(--encre-faible)]">Aucun bon pour l&apos;instant.</li>}
        </ul>
      </section>
    </div>
  );
}

// ----------------------------------------------------------------- annuaire

const sansAccents = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function OngletAnnuaire({ donnees }: { donnees: DonneesEcran }) {
  const [recherche, setRecherche] = useState("");
  const fiches = donnees.inst.annuaire ?? [];
  const cible = sansAccents(recherche.trim());
  const trouvees = cible ? fiches.filter((f) => sansAccents(`${f.nom} ${f.poste ?? ""} ${f.service ?? ""}`).includes(cible)) : fiches;

  return (
    <div className="space-y-3">
      <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom, poste ou service" aria-label="Rechercher" className={CLASSE_CHAMP} />
      <ul className="space-y-2">
        {trouvees.slice(0, 200).map((f, i) => (
          <li key={`${f.nom}-${i}`} className={CLASSE_CARTE}>
            <p className="font-semibold">{f.nom}</p>
            <p className="text-xs text-[var(--encre-faible)]">{[f.poste, f.service].filter(Boolean).join(" · ")}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {f.numeros.map((n) => (
                <a key={n.numero} href={`tel:${n.numero.replace(/\s/g, "")}`} className="font-medium text-marque-600 underline-offset-4 hover:underline">
                  {n.numero}
                </a>
              ))}
              {f.emails.map((e) => (
                <a key={e} href={`mailto:${e}`} className="break-all text-[var(--encre-douce)] underline-offset-4 hover:underline">
                  {e}
                </a>
              ))}
            </div>
          </li>
        ))}
        {trouvees.length === 0 && <li className="text-sm text-[var(--encre-faible)]">Personne ne correspond.</li>}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------- file d'envoi

function resume(m: Mutation, donnees: DonneesEcran): string {
  const chantier = (id: string) => donnees.inst.chantiers.find((c) => c.id === id)?.code ?? "chantier";
  switch (m.type) {
    case "journal.enregistrer":
      return `${chantier(m.donnees.projetId)} · ${m.donnees.jour.split("-").reverse().join("/")}${m.donnees.soumettre ? " · à soumettre" : ""}`;
    case "presence.arrivee":
      return `${chantier(m.donnees.projetId)} · ${donnees.inst.intervenants.find((w) => w.id === m.donnees.workerId)?.nom ?? "intervenant"} à ${m.donnees.heure}`;
    case "presence.depart":
      return `${chantier(m.donnees.projetId)} · départ à ${m.donnees.heure}`;
    case "bon.demander":
      return `${fcfa(montantOuZero(m.donnees.montant))} · ${m.donnees.beneficiaire}`;
    case "tache.geste": {
      const t = donnees.inst.taches?.find((x) => x.id === m.donnees.tacheId);
      return `${m.donnees.geste === "terminer" ? "Terminer" : "Démarrer"} ${t ? `${t.numero} · ${t.titre}` : "la tâche"}`;
    }
  }
}

export function OngletFile({ donnees, visites }: { donnees: DonneesEcran; visites: number }) {
  const { saisies } = donnees;

  async function abandonner(s: SaisieLocale) {
    if (!(await confirmer("Abandonner cette saisie ? Elle ne sera pas enregistrée.", { action: "Abandonner", danger: true }))) return;
    await retirerSaisie(s.mutation.id);
  }

  /** Conflit sur une page de journal : la version de l'appareil remplace celle du serveur, à la demande. */
  async function remplacer(s: SaisieLocale) {
    const m = s.mutation;
    if (m.type !== "journal.enregistrer") return;
    if (!(await confirmer("Remplacer la page enregistrée en ligne par la vôtre ? Ce qu'un collègue y a écrit entre-temps sera perdu.", { action: "Remplacer", danger: true }))) return;
    await retirerSaisie(m.id);
    await ajouterSaisie({ type: m.type, baseVersion: m.baseVersion, donnees: { ...m.donnees, forcer: true } });
  }

  if (saisies.length === 0) {
    return <p className={`${CLASSE_CARTE} text-sm text-[var(--encre-douce)]`}>{visites > 0 ? `${visites > 1 ? `${visites} rapports de visite restent` : "1 rapport de visite reste"} à envoyer : voir « Visites ».` : "Rien en attente : tout ce qui a été saisi sur cet appareil est enregistré au serveur."}</p>;
  }

  return (
    <ul className="space-y-2">
      {saisies.map((s) => (
        <li key={s.mutation.id} className={CLASSE_CARTE}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold">{LIBELLE_MUTATION[s.mutation.type]}</p>
              <p className="text-sm text-[var(--encre-douce)]">{resume(s.mutation, donnees)}</p>
              <p className="text-xs text-[var(--encre-faible)]">Saisie le {new Date(s.mutation.creeLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</p>
            </div>
            <Pastille ton={s.etat === "a_envoyer" ? "alerte" : "danger"}>{s.etat === "a_envoyer" ? "À envoyer" : s.etat === "conflit" ? "Conflit" : "Refusée"}</Pastille>
          </div>
          {s.message && <p className="mt-2 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-600">{s.message}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {s.etat === "conflit" && (
              <button type="button" onClick={() => void remplacer(s)} className={CLASSE_BOUTON_SECONDAIRE}>
                Garder ma version
              </button>
            )}
            <button type="button" onClick={() => void abandonner(s)} className={CLASSE_BOUTON_SECONDAIRE}>
              {s.etat === "a_envoyer" ? "Annuler la saisie" : s.etat === "conflit" ? "Garder la version en ligne" : "Retirer"}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

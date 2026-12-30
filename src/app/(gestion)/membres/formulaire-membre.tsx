"use client";

import { useActionState, useState } from "react";
import Link from "next/link";

import { Fenetre } from "@/components/ui/fenetre";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import type { CollaborateurSansAcces, RoleAttribuable } from "@/lib/auth/membres";
import { estRoleAssocie } from "@/lib/droits/rubriques";
import { ajouterMembre, type EtatMembre } from "./actions";
import { MotDePasseRemis } from "./mot-de-passe-remis";
import { OptionsRoles } from "./options-roles";
import { domainePrincipal, domainesTexte } from "@/lib/reglages";

/**
 * Ouverture d'un accès.
 *
 * Trois champs : la personne, choisie dans le personnel, l'adresse e-mail et
 * le rôle. Le nom ne se saisit pas : il vient de la fiche du collaborateur, à
 * laquelle le compte se rattache pour lui ouvrir son espace. L'adresse
 * professionnelle de la fiche est proposée, et reste modifiable.
 *
 * Un associé n'est pas un salarié : son nom se saisit, sans fiche, et son
 * rôle est fixé. Le choix n'apparaît qu'à qui peut attribuer ce rôle.
 */
export function FormulaireMembre({
  roles,
  collaborateurs,
}: {
  roles: RoleAttribuable[];
  collaborateurs: CollaborateurSansAcces[];
}) {
  const [ouvert, setOuvert] = useState(false);
  const [etat, action, enCours] = useActionState<EtatMembre, FormData>(
    ajouterMembre,
    {},
  );

  // Le rôle retenu est suivi ici pour que sa description accompagne le choix :
  // « Caissier » ou « Magasinier » ne dit pas ce que le rôle ouvre, et c'est
  // pourtant la seule chose que le gérant a besoin de savoir à cet instant.
  const [choisi, setChoisi] = useState<string | undefined>(undefined);
  const [dernierAjout, setDernierAjout] = useState(etat);
  const [remis, setRemis] = useState<EtatMembre | null>(null);
  const [employeeId, setEmployeeId] = useState("");
  const [email, setEmail] = useState("");
  const [associe, setAssocie] = useState(false);
  const roleAssocie = roles.find((role) => estRoleAssocie(role.cle));
  const sansFiche = associe && roleAssocie !== undefined;
  const choisirNature = (valeur: boolean) => {
    setAssocie(valeur);
    setEmployeeId("");
    setEmail("");
  };
  if (etat !== dernierAjout) {
    setDernierAjout(etat);
    if (etat.ajoute) {
      setOuvert(false);
      setEmployeeId("");
      setEmail("");
      setAssocie(false);
      if (etat.motDePasse) setRemis(etat);
    }
  }

  // Sans rôle à donner, il n'y a pas d'accès à ouvrir : un compte sans rôle
  // n'ouvrirait aucun écran. Le dire vaut mieux qu'un formulaire dont la liste
  // déroulante est vide.
  if (roles.length === 0) {
    return (
      <p className="text-sm text-[var(--encre-douce)]">
        Aucun rôle à attribuer pour l&apos;instant.
      </p>
    );
  }

  // Pas de bandeau de confirmation, contrairement aux autres formulaires de
  // l'application : la personne ajoutée apparaît aussitôt dans le tableau,
  // avec son nom et son numéro. Un message en plus survivrait aux gestes
  // suivants et finirait par annoncer « peut désormais se connecter » à côté
  // d'une ligne qu'on vient de suspendre.
  // La secrétaire d'abord : c'est l'accès le plus souvent ouvert, et le plus
  // étroit. Élargir se fait alors en connaissance de cause, alors qu'un rôle
  // trop large proposé par défaut ne se remarque qu'au moment du dégât.
  const parDefaut = roles.find((role) => role.cle === "secretaire") ?? roles[0];
  const retenu = roles.find((role) => role.id === choisi) ?? parDefaut;

  return (
    <>
      {remis?.motDePasse && remis.email && remis.ajoute && (
        <MotDePasseRemis
          nom={remis.ajoute}
          email={remis.email}
          motDePasse={remis.motDePasse}
          onFermer={() => setRemis(null)}
        />
      )}
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className="h-cible rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700"
      >
        + Nouveau compte
      </button>
      <Fenetre ouverte={ouvert} titre="Nouvel accès" presentation="ample" onFermer={() => setOuvert(false)}>
    <form action={action} className="px-5 py-4 text-left">

      {roleAssocie && (
        <fieldset className="mb-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <legend className="mb-1.5 font-semibold">Pour qui ?</legend>
          {[
            { valeur: false, libelle: "Un collaborateur du personnel" },
            { valeur: true, libelle: "Un associé, sans fiche au personnel" },
          ].map((o) => (
            <label key={String(o.valeur)} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="sansFiche" value={o.valeur ? "1" : ""} checked={sansFiche === o.valeur} onChange={() => choisirNature(o.valeur)} className="size-4 accent-marque-600" />
              {o.libelle}
            </label>
          ))}
        </fieldset>
      )}

      {collaborateurs.length === 0 && !sansFiche ? (
        <p className="mb-4 rounded-lg bg-[var(--surface-creuse)] px-3 py-2.5 text-sm text-[var(--encre-douce)]">
          Tous les collaborateurs en poste ont déjà un accès, ou le personnel est vide. Ajoutez d&apos;abord la
          personne dans{" "}
          <Link href="/rh" className="font-semibold text-marque-600 underline">
            Personnel
          </Link>
          , puis revenez ici.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        {sansFiche ? (
          <Champ libelle="Nom de l'associé" precision="Il ne compte ni dans l'effectif, ni dans les présences.">
            <input name="nom" required minLength={2} maxLength={120} autoFocus autoComplete="off" className={CLASSE_CHAMP} />
          </Champ>
        ) : (
        <Champ libelle="Collaborateur" precision="Le nom vient de sa fiche du personnel, et son compte s'y rattache.">
          <select
            name="employeeId"
            required
            autoFocus
            value={employeeId}
            disabled={collaborateurs.length === 0}
            onChange={(evenement) => {
              const id = evenement.target.value;
              setEmployeeId(id);
              const fiche = collaborateurs.find((c) => c.employeeId === id);
              setEmail(fiche?.emailProfessionnel ?? "");
            }}
            className={CLASSE_CHAMP}
          >
            <option value="" disabled>
              Choisir dans le personnel…
            </option>
            {collaborateurs.map((c) => (
              <option key={c.employeeId} value={c.employeeId}>
                {c.nom} · {c.poste}
                {c.service ? ` (${c.service})` : ""}
              </option>
            ))}
          </select>
        </Champ>
        )}

        <Champ
          libelle="Adresse e-mail"
          precision={`C'est avec elle qu'elle se connectera. Seules les adresses ${domainesTexte()} sont admises.`}
        >
          <input
            name="email"
            type="email"
            required
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(evenement) => setEmail(evenement.target.value)}
            placeholder={`awa.kone@${domainePrincipal()}`}
            className={CLASSE_CHAMP}
          />
        </Champ>

        <Champ libelle="Rôle" precision={(sansFiche ? roleAssocie : retenu)?.description ?? undefined}>
          {sansFiche ? (
            <>
              <input type="hidden" name="roleId" value={roleAssocie.id} />
              <input readOnly value={roleAssocie.nom} className={CLASSE_CHAMP} />
            </>
          ) : (
          <select
            name="roleId"
            value={retenu?.id}
            onChange={(evenement) => setChoisi(evenement.target.value)}
            className={CLASSE_CHAMP}
          >
            <OptionsRoles roles={roles} />
          </select>
          )}
        </Champ>
      </div>

      {etat.erreur && (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600"
        >
          {etat.erreur}
        </p>
      )}

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={enCours || (collaborateurs.length === 0 && !sansFiche)}
          className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
        >
          {enCours ? "Enregistrement…" : "Ouvrir l'accès"}
        </button>
      </div>
    </form>
      </Fenetre>
    </>
  );
}

import Link from "next/link";
import { Fragment } from "react";

import { chercher, enFrancais, traduire } from "./traduire";

type Proprietes = Record<string, unknown> & { children?: unknown };

/** Attributs lus par une personne, à l'œil ou au lecteur d'écran. */
const ATTRIBUTS = ["placeholder", "title", "aria-label", "alt", "label", "aria-description", "aria-roledescription"] as const;
/** Ce que la balise contient est une saisie ou du code, pas un texte de l'application. */
const INTACTES = new Set<unknown>(["script", "style", "textarea", "code", "pre", "title"]);

const estTexte = (e: unknown): e is string | number => typeof e === "string" || typeof e === "number";
const estVide = (e: unknown) => e === null || e === undefined || typeof e === "boolean" || e === "";

function traduireEnfants(enfants: unknown): unknown {
  if (typeof enfants === "string") return traduire(enfants);
  if (!Array.isArray(enfants)) return enfants;
  // Une phrase coupée par des valeurs (« 3 facture » + « s ») : la phrase entière d'abord, les morceaux ensuite.
  const pleins = enfants.filter((e) => !estVide(e));
  if (pleins.length > 1 && pleins.every(estTexte)) {
    const phrase = pleins.join("");
    const traduite = chercher(phrase.trim().replace(/[\s\u00a0\u202f]+/g, " "));
    if (traduite !== null) return [phrase.replace(phrase.trim(), () => traduite)];
  }
  return enfants.map((e) => (typeof e === "string" ? traduire(e) : e));
}

/**
 * Les propriétés d'un élément, dans la langue de l'entreprise. Seules les
 * balises, les fragments et les liens de Next sont touchés : un texte passé à
 * un composant finit toujours dans une balise, et s'y traduit une seule fois.
 */
export function proprietesTraduites(type: unknown, props: Proprietes): Proprietes {
  if (enFrancais() || INTACTES.has(type) || (typeof type !== "string" && type !== Fragment && type !== Link) || props.translate === "no") return props;
  const sortie: Proprietes = { ...props };
  if ("children" in props) {
    sortie.children = traduireEnfants(props.children);
    // Sans `value`, une option vaut son texte : la traduire changerait ce qui s'enregistre.
    if (type === "option" && props.value === undefined) sortie.value = Array.isArray(props.children) ? props.children.filter((e) => !estVide(e)).join("") : props.children;
  }
  for (const a of ATTRIBUTS) if (typeof props[a] === "string") sortie[a] = traduire(props[a]);
  return sortie;
}

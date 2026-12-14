import Link from "next/link";

import { peut } from "@/lib/droits/garde";

const ONGLETS = [
  { href: "/tresorerie/caisse", libelle: "Bons de caisse" },
  { href: "/tresorerie/caisse/commandes", libelle: "Bons de commande internes" },
  { href: "/tresorerie/caisse/tableau", libelle: "Tableau de caisse" },
] as const;

/** Qui voit le tableau de caisse : qui consulte la trésorerie ou tient une caisse. */
export async function voitTableauCaisse(): Promise<boolean> {
  const [consulter, tenir] = await Promise.all([peut("tresorerie.consulter"), peut("tresorerie.caisse.tenir")]);
  return consulter || tenir;
}

/**
 * Les pièces du module Bon de caisse : la sortie d'argent de la petite
 * caisse, le besoin chiffré du personnel, et le tableau qui retrace tout ce
 * qui est entré et sorti d'une caisse. Le bon de commande fournisseur, lui,
 * vit dans Achats.
 */
export async function OngletsCaisse({ actif }: { actif: (typeof ONGLETS)[number]["href"] }) {
  const tableau = await voitTableauCaisse();
  const onglets = ONGLETS.filter((o) => tableau || o.href !== "/tresorerie/caisse/tableau");
  return (
    <nav aria-label="Pièces de la caisse" className="mb-4 inline-flex flex-wrap rounded-lg border border-[var(--filet)] bg-[var(--surface)] p-0.5 text-sm font-semibold print:hidden">
      {onglets.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          aria-current={o.href === actif ? "page" : undefined}
          className={`rounded-md px-3 py-1.5 ${o.href === actif ? "bg-marque-600 text-white" : "text-[var(--encre-douce)] hover:text-[var(--encre)]"}`}
        >
          {o.libelle}
        </Link>
      ))}
    </nav>
  );
}

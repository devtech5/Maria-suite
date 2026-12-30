import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmtEntier } from "@/lib/format";
import { correspond, lireFiltresListe } from "@/lib/recherche";
import { NATURES_CONGE, ajouterJours, heureLocale, jourLocal, jourSemaine, type EtatJour } from "@/modules/presences/calcul";
import { reglagesDe } from "@/modules/presences/creation";
import { registre } from "@/modules/presences/requetes";

export const metadata: Metadata = { title: "Registre des présences" };

const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;

function bornes(mois: string): { debut: string; fin: string } {
  const debut = `${mois}-01`;
  const [a, m] = mois.split("-").map(Number);
  const suivant = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
  return { debut, fin: ajouterJours(suivant, -1) };
}

function decaler(mois: string, n: number): string {
  const [a, m] = mois.split("-").map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** Une case : une lettre et une couleur, la précision en infobulle. */
function Case({ e }: { e: EtatJour }) {
  const base = "flex size-6 print:mx-auto print:size-[4.6mm] items-center justify-center rounded text-[10px] font-bold";
  switch (e.etat) {
    case "present":
      return (
        <span title={`Arrivée ${e.arrivee}, dernière activité ${e.derniere}${e.retard ? ` — retard ${e.retard} min` : ""}`} className={`${base} ${e.retard ? "bg-alerte-50 text-alerte-600" : "bg-valide-50 text-valide-600"}`}>
          {e.retard ? "R" : "P"}
        </span>
      );
    case "conge":
      return (
        <span title={NATURES_CONGE[e.nature].libelle} className={`${base} bg-marque-100 text-marque-700`}>
          C
        </span>
      );
    case "permission":
      return (
        <span title="Absence autorisée (permission accordée)" className={`${base} bg-or-50 text-or-700`}>
          AU
        </span>
      );
    case "ferie":
      return (
        <span title={e.libelle} className={`${base} bg-[var(--surface-creuse)] text-[var(--encre-faible)]`}>
          F
        </span>
      );
    case "absent":
      return (
        <span title="Ni pointé, ni en congé" className={`${base} bg-danger-50 text-danger-600`}>
          A
        </span>
      );
    case "repos":
      return <span className={`${base} text-[var(--encre-faible)]`}>·</span>;
    default:
      return <span className={base} />;
  }
}

export default async function PageRegistre({ searchParams }: PageProps<"/presences/registre">) {
  if (!(await peut("presences.consulter"))) return <AccesRefuse droit="presences.consulter" />;
  const saisir = await peut("presences.gerer");
  const session = await exigerEntreprise();
  const r = await reglagesDe(session.organizationId);
  const maintenant = new Date();
  const aujourdhui = jourLocal(maintenant, r.fuseau);
  const parametres = await searchParams;
  const { mois: brut } = parametres;
  // Recherche seule : le mois affiché tient lieu de période.
  const filtres = lireFiltresListe(parametres);
  const mois = typeof brut === "string" && MOIS.test(brut) ? brut : aujourdhui.slice(0, 7);
  const { debut, fin } = bornes(mois);
  const { jours, feries, lignes } = await registre(session.organizationId, debut, fin, r, aujourdhui, heureLocale(maintenant, r.fuseau));
  const affichees = lignes.filter((l) => correspond(filtres.q, [l.salarie.nom, l.salarie.matricule, l.salarie.poste]));
  const libelle = new Date(`${debut}T00:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      {/* Trente et un jours et cinq totaux : la feuille se couche, et le mois tient en entier. */}
      <style>{"@page { size: A4 landscape; } @media print { #registre-presences { width: 100%; font-size: 7.5pt; } #registre-presences th, #registre-presences td { padding: 0.8mm 0.4mm; } }"}</style>
      <EnTetePage
        titre={`Registre — ${libelle}`}
        sousTitre="P présent · R en retard · C congé · AU absence autorisée · F férié · A absent, ni pointé ni en congé"
        actions={
          <div className="flex gap-1 print:hidden">
            <BoutonImprimer />
            {saisir && (
              <Link href={`/presences/saisie?jour=${mois === aujourdhui.slice(0, 7) ? aujourdhui : fin}`} className="h-cible flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                Saisir une journée
              </Link>
            )}
            <form className="flex gap-1">
              <input type="month" name="mois" defaultValue={mois} max={aujourdhui.slice(0, 7)} aria-label="Aller au mois" className="h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-2 text-sm" />
              <button type="submit" className="h-cible rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]">
                Aller
              </button>
            </form>
            <Link href={`/presences/registre?mois=${decaler(mois, -1)}${filtres.q ? `&q=${encodeURIComponent(filtres.q)}` : ""}`} className="h-cible flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]">
              ← Mois précédent
            </Link>
            {mois < aujourdhui.slice(0, 7) && (
              <Link href={`/presences/registre?mois=${decaler(mois, 1)}${filtres.q ? `&q=${encodeURIComponent(filtres.q)}` : ""}`} className="h-cible flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]">
                Mois suivant →
              </Link>
            )}
          </div>
        }
      />
      {lignes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] p-6 text-sm text-[var(--encre-douce)]">Aucun collaborateur en poste sur ce mois.</p>
      ) : (
        <>
          <Recherche
            chemin={`/presences/registre?mois=${mois}`}
            valeur={filtres.q}
            placeholder="Collaborateur, matricule, poste…"
            filtres={<input type="hidden" name="mois" value={mois} />}
            resultats={filtres.q ? `${fmtEntier(affichees.length)} sur ${fmtEntier(lignes.length)}` : undefined}
          />
          {affichees.length === 0 ? (
            <EtatVide titre="Aucun résultat" message="Aucun collaborateur en poste sur ce mois ne répond à cette recherche." />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
              <table id="registre-presences" className="border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 bg-[var(--surface-creuse)] px-3 py-2 text-left font-semibold">Collaborateur</th>
                    {jours.map((j) => (
                      <th key={j} title={feries.get(j)} className={`px-0.5 py-2 text-center font-medium ${jourSemaine(j) >= 6 ? "text-[var(--encre-faible)]" : ""} ${j === aujourdhui ? "text-marque-600" : ""}`}>
                        {saisir && j <= aujourdhui ? (
                          <Link href={`/presences/saisie?jour=${j}`} title={`Saisir le ${j.split("-").reverse().join("/")}`} className="hover:text-marque-600 hover:underline print:no-underline">
                            {Number(j.slice(8))}
                          </Link>
                        ) : (
                          Number(j.slice(8))
                        )}
                      </th>
                    ))}
                    <th className="px-2 py-2 text-right font-semibold">Présent</th>
                    <th className="px-2 py-2 text-right font-semibold">Retards</th>
                    <th className="px-2 py-2 text-right font-semibold">Absent</th>
                    <th className="px-2 py-2 text-right font-semibold">Congé</th>
                    <th className="px-2 py-2 text-right font-semibold">Autorisé</th>
                  </tr>
                </thead>
                <tbody>
                  {affichees.map((l) => (
                    <tr key={l.salarie.id} className="border-t border-[var(--filet)]">
                      <td className="sticky left-0 z-10 whitespace-nowrap bg-[var(--surface)] px-3 py-1.5 font-medium">
                        {l.salarie.nom}
                        <span className="block text-[10px] font-normal text-[var(--encre-faible)]">{l.salarie.matricule}</span>
                      </td>
                      {l.jours.map((e, i) => (
                        <td key={jours[i]} className="px-0.5 py-1.5">
                          {saisir && jours[i] <= aujourdhui ? (
                            <Link href={`/presences/saisie?jour=${jours[i]}`} aria-label={`Saisir le ${jours[i].split("-").reverse().join("/")}`} className="block rounded hover:ring-2 hover:ring-marque-300">
                              <Case e={e} />
                            </Link>
                          ) : (
                            <Case e={e} />
                          )}
                        </td>
                      ))}
                      <td className="chiffres px-2 text-right">{l.presents}</td>
                      <td className="chiffres px-2 text-right">{l.retards}</td>
                      <td className="chiffres px-2 text-right">{l.absences}</td>
                      <td className="chiffres px-2 text-right">{l.conges}</td>
                      <td className="chiffres px-2 text-right">{l.permissions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}

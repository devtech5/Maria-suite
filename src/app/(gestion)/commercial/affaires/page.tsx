import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ChampsAffaire, type OptionsAffaire } from "@/components/crm/champs-affaire";
import { Pipeline, type CarteAffaire } from "@/components/crm/pipeline";
import { FormulaireRepliable } from "@/components/ui/operations";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { creerAffaire } from "@/modules/crm/actions";
import { accesCrm } from "@/modules/crm/acces";
import {
  DELAI_RELANCE_DEVIS_JOURS,
  LIBELLE_ETAPE,
  bilanPipeline,
  entonnoirAffaires,
  entonnoirProspection,
  estOuverte,
  joursDepuis,
  pondere,
  previsionParMois,
  tauxEntier,
  type Etape,
  type EtageEntonnoir,
} from "@/modules/crm/regles";
import { aujourdhuiPour, devisRattachables, listerAffaires, prospectsOuverts, statutsProspects, suivisAFaire, type AffaireVue } from "@/modules/crm/requetes";
import { listerPieces } from "@/modules/facturation/requetes";
import { LIBELLE_CANAL } from "@/modules/prospection/regles";
import { clientsPourRattacher, commerciauxActifs } from "@/modules/prospection/requetes";

export const metadata: Metadata = { title: "Affaires" };

const VUES = [
  { cle: "pipeline", libelle: "Pipeline" },
  { cle: "previsions", libelle: "Prévisions et conversion" },
  { cle: "relances", libelle: "À relancer" },
] as const;
type Vue = (typeof VUES)[number]["cle"];

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const libelleMois = (m: string) => (m === "retard" ? "Date passée" : m === "sans_date" ? "Sans date prévue" : `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`);

export default async function PageAffaires({ searchParams }: PageProps<"/commercial/affaires">) {
  const a = await accesCrm();
  if (!a.affaires) return <AccesRefuse droit="commercial.prospection.planifier" />;
  const demande = await searchParams;
  const vue: Vue = VUES.some((v) => v.cle === demande.vue) ? (demande.vue as Vue) : "pipeline";
  const org = a.session.organizationId;
  const filtreCommercial = a.superviser && typeof demande.commercial === "string" ? demande.commercial : null;

  const [toutes, aujourdhui, commerciaux] = await Promise.all([listerAffaires(org), aujourdhuiPour(org), a.superviser ? commerciauxActifs(org) : Promise.resolve(null)]);
  const visibles = toutes.filter((x) => a.voit(x) && (!filtreCommercial || x.commercialId === filtreCommercial));
  const bilan = bilanPipeline(
    visibles.map((x) => ({ ...x, etape: x.etape as Etape, closeLe: x.closeLe ? x.closeLe.toISOString().slice(0, 10) : null })),
    aujourdhui,
  );

  const lien = (v: Vue) => {
    const p = new URLSearchParams();
    if (v !== "pipeline") p.set("vue", v);
    if (filtreCommercial) p.set("commercial", filtreCommercial);
    const q = p.toString();
    return `/commercial/affaires${q ? `?${q}` : ""}`;
  };

  let formulaire: React.ReactNode = null;
  let options: OptionsAffaire | null = null;
  if (vue === "pipeline") {
    const [clients, ouverts, devis] = await Promise.all([clientsPourRattacher(org), prospectsOuverts(org), devisRattachables(org)]);
    options = {
      clients,
      // Un commercial n'ouvre une affaire que sur ses propres prospects.
      prospects: a.superviser ? ouverts : ouverts.filter((p) => p.commercialId === a.monCommercialId),
      commerciaux,
      devis,
    };
    formulaire = (
      <FormulaireRepliable libelle="Nouvelle affaire" titre="Nouvelle affaire" action={creerAffaire} presentation="ample">
        <ChampsAffaire options={options} aujourdhui={aujourdhui} />
      </FormulaireRepliable>
    );
  }

  return (
    <>
      <EnTetePage
        titre="Affaires"
        sousTitre="Les ventes en cours, de la découverte à la signature : pipeline, prévisions et relances"
        actions={formulaire}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CarteIndicateur libelle="Pipeline en cours" valeur={fmt(bilan.ouvert.montant)} unite={symboleCourt()} precision={`${bilan.ouvert.nombre} affaire${bilan.ouvert.nombre > 1 ? "s" : ""}`} ton="marque" />
        <CarteIndicateur libelle="Prévision pondérée" valeur={fmt(bilan.ouvert.pondere)} unite={symboleCourt()} precision="Montant × probabilité de chaque affaire" />
        <CarteIndicateur libelle={`Gagné en ${aujourdhui.slice(0, 4)}`} valeur={fmt(bilan.gagneAnnee.montant)} unite={symboleCourt()} precision={`${bilan.gagneAnnee.nombre} affaire${bilan.gagneAnnee.nombre > 1 ? "s" : ""}`} ton="valide" />
        <CarteIndicateur
          libelle="Taux de réussite"
          valeur={bilan.tauxReussite === null ? "—" : `${bilan.tauxReussite} %`}
          precision={bilan.enRetard ? `${bilan.enRetard} affaire${bilan.enRetard > 1 ? "s" : ""} à la date dépassée` : "Gagnées sur affaires closes"}
          ton={bilan.enRetard ? "alerte" : "neutre"}
        />
      </div>

      <nav aria-label="Vues" className="mb-4 flex flex-wrap items-center gap-1.5">
        {VUES.map((v) => (
          <Link
            key={v.cle}
            href={lien(v.cle)}
            aria-current={vue === v.cle ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
              vue === v.cle ? "border-marque-600 bg-marque-600 text-white" : "border-[var(--filet)] bg-[var(--surface)] hover:bg-[var(--surface-creuse)]"
            }`}
          >
            {v.libelle}
          </Link>
        ))}
        {commerciaux && commerciaux.length > 0 && (
          <form className="ml-auto flex items-center gap-2 text-sm">
            {vue !== "pipeline" && <input type="hidden" name="vue" value={vue} />}
            <select name="commercial" defaultValue={filtreCommercial ?? ""} className="h-9 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-2 text-sm">
              <option value="">Tous les commerciaux</option>
              {commerciaux.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>
            <button type="submit" className="h-9 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-xs font-semibold">
              Filtrer
            </button>
          </form>
        )}
      </nav>

      {vue === "pipeline" && options && <VuePipeline affaires={visibles} options={options} aujourdhui={aujourdhui} />}
      {vue === "previsions" && <VuePrevisions affaires={visibles} aujourdhui={aujourdhui} organizationId={org} superviser={a.superviser} monCommercialId={a.monCommercialId} filtreCommercial={filtreCommercial} />}
      {vue === "relances" && <VueRelances affaires={visibles} aujourdhui={aujourdhui} organizationId={org} superviser={a.superviser} userId={a.session.userId} monCommercialId={a.monCommercialId} />}
    </>
  );
}

function versCarte(x: AffaireVue): CarteAffaire {
  return {
    id: x.id,
    numero: x.numero,
    titre: x.titre,
    tiersId: x.tiersId,
    prospectId: x.prospectId,
    commercialId: x.commercialId,
    montant: x.montant,
    etape: x.etape as Etape,
    probabilite: x.probabilite,
    dateCloturePrevue: x.dateCloturePrevue,
    devisId: x.devisId,
    notes: x.notes,
    client: x.client,
    prospect: x.prospect,
    commercial: x.commercial,
    devisNumero: x.devisNumero,
    motifPerte: x.motifPerte,
  };
}

function VuePipeline({ affaires, options, aujourdhui }: { affaires: AffaireVue[]; options: OptionsAffaire; aujourdhui: string }) {
  // Les closes depuis plus de 90 jours quittent le tableau : elles restent comptées dans les prévisions.
  const recentes = affaires.filter((x) => estOuverte(x.etape as Etape) || (x.closeLe && joursDepuis(x.closeLe.toISOString().slice(0, 10), aujourdhui) <= 90));
  if (affaires.length === 0) {
    return (
      <EtatVide
        titre="Aucune affaire en cours"
        message="Une affaire, c'est une vente espérée : un titre, le client (ou le prospect), le montant et la date de signature prévue. Elle avance ensuite de colonne en colonne jusqu'à gagnée ou perdue."
      />
    );
  }
  return <Pipeline affaires={recentes.map(versCarte)} options={options} aujourdhui={aujourdhui} />;
}

function Entonnoir({ titre, etages }: { titre: string; etages: EtageEntonnoir[] }) {
  const max = Math.max(1, etages[0]?.nombre ?? 0);
  return (
    <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold">{titre}</h2>
      <ol className="space-y-2">
        {etages.map((e) => (
          <li key={e.libelle}>
            <div className="flex items-baseline justify-between text-sm">
              <span>{e.libelle}</span>
              <span className="chiffres">
                <strong>{e.nombre}</strong>
                {e.taux !== null && <span className="ml-2 text-xs text-[var(--encre-faible)]">{e.taux} % de l&apos;étape d&apos;avant</span>}
              </span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[var(--surface-creuse)]">
              <div className="h-full rounded-full bg-marque-600" style={{ width: `${Math.floor((e.nombre * 100) / max)}%` }} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

async function VuePrevisions({
  affaires,
  aujourdhui,
  organizationId,
  superviser,
  monCommercialId,
  filtreCommercial,
}: {
  affaires: AffaireVue[];
  aujourdhui: string;
  organizationId: string;
  superviser: boolean;
  monCommercialId: string | null;
  filtreCommercial: string | null;
}) {
  const bilans = affaires.map((x) => ({ ...x, etape: x.etape as Etape, closeLe: x.closeLe ? x.closeLe.toISOString().slice(0, 10) : null }));
  const prevision = previsionParMois(bilans, aujourdhui);
  const commercialVu = superviser ? filtreCommercial : monCommercialId;
  const [statuts, equipe] = await Promise.all([statutsProspects(organizationId), commerciauxActifs(organizationId)]);
  const noms = new Map(equipe.map((c) => [c.id, c.nom]));
  const vus = statuts.filter((s) => (superviser && !commercialVu) || s.commercialId === commercialVu);

  // Par commercial : prospects, convertis, affaires gagnées et pondéré en cours.
  const parCommercial = new Map<string, { nom: string; prospects: number; convertis: number; gagnees: number; perdues: number; gagne: number; pondere: number }>();
  const ligne = (id: string | null, nom: string | null) => {
    const cle = id ?? "—";
    let l = parCommercial.get(cle);
    if (!l) {
      l = { nom: nom ?? "Non attribuées", prospects: 0, convertis: 0, gagnees: 0, perdues: 0, gagne: 0, pondere: 0 };
      parCommercial.set(cle, l);
    }
    return l;
  };
  for (const x of affaires) {
    const l = ligne(x.commercialId, x.commercial);
    if (x.etape === "gagnee") {
      l.gagnees += 1;
      l.gagne += x.montant;
    } else if (x.etape === "perdue") l.perdues += 1;
    else l.pondere += pondere(x.montant, x.probabilite);
  }
  for (const s of vus) {
    const l = ligne(s.commercialId, noms.get(s.commercialId) ?? s.commercial);
    l.prospects += 1;
    if (s.statut === "converti") l.convertis += 1;
  }

  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 text-sm font-semibold">Prévision des ventes par mois de signature</h2>
        {prevision.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">Aucune affaire en cours.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <Th>Mois</Th>
                <Th aligne="droite">Affaires</Th>
                <Th aligne="droite">Montant</Th>
                <Th aligne="droite">Pondéré</Th>
              </tr>
            </thead>
            <tbody>
              {prevision.map((m) => (
                <tr key={m.mois}>
                  <Td fort>{m.mois === "retard" ? <span className="text-danger-600">{libelleMois(m.mois)}</span> : libelleMois(m.mois)}</Td>
                  <Td aligne="droite" chiffres>
                    {m.nombre}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {fmt(m.montant)}
                  </Td>
                  <Td aligne="droite" chiffres fort>
                    {fmt(m.pondere)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Entonnoir titre="Entonnoir de la prospection" etages={entonnoirProspection(vus.map((s) => s.statut))} />
        <Entonnoir titre="Entonnoir des affaires" etages={entonnoirAffaires(bilans.map((x) => x.etape))} />
      </div>

      {parCommercial.size > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Par commercial</h2>
          <Tableau>
            <thead>
              <tr>
                <Th>Commercial</Th>
                <Th aligne="droite">Prospects</Th>
                <Th aligne="droite">Devenus clients</Th>
                <Th aligne="droite">Affaires gagnées</Th>
                <Th aligne="droite">Réussite</Th>
                <Th aligne="droite">Gagné</Th>
                <Th aligne="droite">Pondéré en cours</Th>
              </tr>
            </thead>
            <tbody>
              {[...parCommercial.values()].map((l) => {
                const conversion = tauxEntier(l.convertis, l.prospects);
                const reussite = tauxEntier(l.gagnees, l.gagnees + l.perdues);
                return (
                  <tr key={l.nom}>
                    <Td fort>{l.nom}</Td>
                    <Td aligne="droite" chiffres>
                      {l.prospects}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {l.convertis}
                      {conversion !== null ? ` (${conversion} %)` : ""}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {l.gagnees}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {reussite === null ? "—" : `${reussite} %`}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {fmt(l.gagne)}
                    </Td>
                    <Td aligne="droite" chiffres fort>
                      {fmt(l.pondere)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>
        </section>
      )}
    </div>
  );
}

async function VueRelances({
  affaires,
  aujourdhui,
  organizationId,
  superviser,
  userId,
  monCommercialId,
}: {
  affaires: AffaireVue[];
  aujourdhui: string;
  organizationId: string;
  superviser: boolean;
  userId: string;
  monCommercialId: string | null;
}) {
  const [pieces, suivis] = await Promise.all([listerPieces(organizationId), suivisAFaire(organizationId, aujourdhui)]);
  // La supervision voit tout ; un commercial, ses devis et ses suivis.
  const devis = pieces.filter((p) => p.aRelancer && (superviser || (monCommercialId !== null && p.commercialId === monCommercialId)));
  const mesSuivis = suivis.filter((s) => superviser || s.responsableUserId === userId);
  const depassees = affaires.filter((x) => estOuverte(x.etape as Etape) && x.dateCloturePrevue !== null && x.dateCloturePrevue < aujourdhui);

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-1 text-sm font-semibold">Devis sans réponse</h2>
        <p className="mb-2 text-xs text-[var(--encre-faible)]">
          Envoyés depuis {DELAI_RELANCE_DEVIS_JOURS} jours ouvrés au moins, ni acceptés, ni refusés, et pas relancés depuis. Leur auteur en reçoit le rappel dans la cloche.
        </p>
        {devis.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">Aucun devis à relancer.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <Th>Devis</Th>
                <Th>Client</Th>
                <Th>Envoyé le</Th>
                <Th>Dernière relance</Th>
                <Th aligne="droite">Montant TTC</Th>
                <Th aligne="droite"> </Th>
              </tr>
            </thead>
            <tbody>
              {devis.map((d) => (
                <tr key={d.id}>
                  <Td chiffres fort>
                    {d.numero}
                  </Td>
                  <Td>{d.clientNom}</Td>
                  <Td chiffres>
                    {fmtDateIso(d.datePiece)} <span className="text-xs text-[var(--encre-faible)]">({joursDepuis(d.datePiece, aujourdhui)} j)</span>
                  </Td>
                  <Td chiffres>{d.derniereRelance ? fmtDateIso(d.derniereRelance) : "Jamais"}</Td>
                  <Td aligne="droite" chiffres>
                    {fmt(d.totalTtc)}
                  </Td>
                  <Td aligne="droite">
                    <Link href={`/commercial/factures?q=${encodeURIComponent(d.numero ?? "")}`} className="text-sm font-semibold text-marque-600 hover:underline">
                      Relancer
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Suivis clients du jour et en retard</h2>
        {mesSuivis.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">Aucun suivi à faire aujourd&apos;hui.</p>
        ) : (
          <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
            {mesSuivis.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className={`chiffres ${s.dateEchange < aujourdhui ? "font-semibold text-danger-600" : ""}`}>{fmtDateIso(s.dateEchange)}</span>
                <Pastille>{LIBELLE_CANAL[s.canal]}</Pastille>
                <Link href={`/commercial?q=${encodeURIComponent(s.client)}`} className="font-semibold hover:underline">
                  {s.client}
                </Link>
                <span className="text-[var(--encre-douce)]">{s.objet}</span>
                {s.responsable && <span className="ml-auto text-xs text-[var(--encre-faible)]">{s.responsable}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Affaires dont la signature prévue est passée</h2>
        {depassees.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">Aucune.</p>
        ) : (
          <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
            {depassees.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="chiffres font-semibold text-danger-600">{fmtDateIso(x.dateCloturePrevue ?? "")}</span>
                <Link href={`/commercial/affaires#affaire-${x.id}`} className="font-semibold hover:underline">
                  {x.numero} · {x.titre}
                </Link>
                <span className="text-[var(--encre-douce)]">{x.client ?? x.prospect}</span>
                <Pastille ton="marque">{LIBELLE_ETAPE[x.etape as Etape]}</Pastille>
                <span className="chiffres ml-auto font-semibold">{fmt(x.montant)} {symboleCourt()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

import "server-only";

import { and, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { correspond, type FiltresListe } from "@/lib/recherche";
import { dansPeriodeSql } from "@/lib/recherche-sql";

import { FICHES_DISCIPLINE, TYPES_FICHE, type TypeFiche } from "./regles";

/** Ce que range le registre : les fiches, les fichiers signés à la demande, les procès-verbaux. */
export const TYPES_REGISTRE = { ...TYPES_FICHE, pdf: "Document déposé", pv: "Procès-verbal" } as const;
export type TypeRegistre = TypeFiche | "pdf" | "pv";
export const estTypeRegistre = (v: unknown): v is TypeRegistre => typeof v === "string" && Object.hasOwn(TYPES_REGISTRE, v);

export interface SignatureRegistre {
  id: string;
  nom: string;
  qualite: string | null;
  pourOrdre: string | null;
  recueilliePar: string | null;
  signeLe: Date;
  retireeLe: Date | null;
  motifRetrait: string | null;
}

export interface DocumentSigne {
  cle: string;
  type: TypeRegistre;
  numero: string;
  titre: string;
  lien: string;
  /** De la plus ancienne à la plus récente. */
  signatures: SignatureRegistre[];
  derniereLe: Date;
}

export interface Registre {
  documents: DocumentSigne[];
  /** Signatures valables, celles retirées à part. */
  signatures: number;
  retirees: number;
  signataires: number;
  /** Plus de lignes que la limite : la période est à resserrer. */
  tronque: boolean;
}

const LIMITE = 3000;

interface Ligne extends Record<string, unknown> {
  id: string;
  type: TypeRegistre;
  cle: string;
  numero: string;
  titre: string;
  lien: string;
  nom: string;
  qualite: string | null;
  pour_ordre: string | null;
  recueillie_par: string | null;
  signe_le: string | Date;
  retiree_le: string | Date | null;
  motif_retrait: string | null;
}

/**
 * Tout ce qui a été signé dans l'application, un document par ligne avec ses
 * signataires. `pour` : le compte qui regarde, borné à ce qu'il a signé,
 * recueilli ou fait signer ; `null` pour qui tient le registre.
 *
 * L'objet d'un PV confidentiel ne sort que pour qui l'a signé ou rédigé,
 * registre ouvert ou non : le tenir n'est pas le lire. Les lettres d'un dossier
 * disciplinaire n'y sont que pour qui les a signées, ou suit ces dossiers
 * (`discipline`).
 */
export async function lireRegistre(organizationId: string, moi: string, tout: boolean, filtres: FiltresListe, type: TypeRegistre | null, discipline = false): Promise<Registre> {
  const mien = (c: SQL) => (tout ? sql`true` : c);
  const conditions = [
    type ? sql`r.type = ${type}` : undefined,
    dansPeriodeSql(sql`r.signe_le`, filtres.periode),
  ];
  const lignes = await db.execute<Ligne>(sql`
    select r.*, u.full_name as recueillie_par from (
      select s.id, s.type, s.fiche as cle, s.numero, s.titre, s.lien, s.nom, s.qualite, s.pour_ordre, s.recueillie_par_user_id as recueilli, s.signe_le, s.retiree_le, s.motif_retrait
        from signatures_fiches s
        where s.organization_id = ${organizationId} and s.deleted_at is null and ${mien(sql`${moi}::uuid in (s.user_id, s.recueillie_par_user_id)`)}
          and (${discipline} or s.type not in (${sql.join(FICHES_DISCIPLINE.map((f) => sql`${f}`), sql`, `)}) or ${moi}::uuid in (s.user_id, s.recueillie_par_user_id))
      union all
      select g.id, 'pdf', d.id::text, d.reference, doc.nom, '/documents/signatures/' || d.id, g.nom, g.fonction, null, null, g.signe_le, null, null
        from signataires g
        join demandes_signature d on d.id = g.demande_id and d.deleted_at is null
        join documents doc on doc.id = d.document_id
        where g.organization_id = ${organizationId} and g.deleted_at is null and g.signe_le is not null and ${mien(sql`${moi}::uuid in (g.user_id, d.user_id)`)}
      union all
      select p.id, 'pv', v.id::text, v.numero,
             case when v.confidentiel and ${moi}::uuid is distinct from v.redige_par_user_id
                   and not exists (select 1 from pv_signatures m where m.pv_id = v.id and m.user_id = ${moi}::uuid and m.deleted_at is null)
                  then 'Confidentiel' else v.objet end,
             '/pv/' || v.id, p.nom, p.qualite, null, p.recueillie_par_user_id, p.signe_le, null, null
        from pv_signatures p
        join proces_verbaux v on v.id = p.pv_id and v.deleted_at is null
        where p.organization_id = ${organizationId} and p.deleted_at is null and ${mien(sql`${moi}::uuid in (p.user_id, p.recueillie_par_user_id, v.redige_par_user_id)`)}
    ) r left join users u on u.id = r.recueilli
    where ${and(...conditions) ?? sql`true`}
    order by r.signe_le desc
    limit ${LIMITE + 1}`);

  const tous = new Map<string, DocumentSigne>();
  for (const l of lignes.slice(0, LIMITE)) {
    const signeLe = new Date(l.signe_le);
    const cle = `${l.type}:${l.cle}`;
    // Les lignes viennent de la plus récente à la plus ancienne : la première donne le titre du jour.
    const d = tous.get(cle) ?? { cle, type: l.type, numero: l.numero, titre: l.titre, lien: l.lien, signatures: [], derniereLe: signeLe };
    d.signatures.unshift({
      id: l.id,
      nom: l.nom,
      qualite: l.qualite,
      pourOrdre: l.pour_ordre,
      recueilliePar: l.recueillie_par,
      signeLe,
      retireeLe: l.retiree_le ? new Date(l.retiree_le) : null,
      motifRetrait: l.motif_retrait,
    });
    tous.set(cle, d);
  }
  // Chercher un nom rend le document entier, avec tous ses signataires.
  const documents = [...tous.values()].filter((d) => correspond(filtres.q, [d.numero, d.titre, TYPES_REGISTRE[d.type], ...d.signatures.flatMap((s) => [s.nom, s.qualite, s.pourOrdre])]));
  const signatures = documents.flatMap((d) => d.signatures);
  const valables = signatures.filter((s) => !s.retireeLe);
  return {
    documents,
    signatures: valables.length,
    retirees: signatures.length - valables.length,
    signataires: new Set(valables.map((s) => s.nom.toLocaleLowerCase("fr"))).size,
    tronque: lignes.length > LIMITE,
  };
}

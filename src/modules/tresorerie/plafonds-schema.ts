import { sql } from "drizzle-orm";
import { check, pgTable, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { roles } from "@/db/schema/rbac";
import { organizations } from "@/db/schema/tenancy";

/**
 * Pouvoirs de dépense : le montant le plus élevé qu'un rôle approuve seul,
 * fixé par le propriétaire. Un rôle sans ligne n'a pas de plafond.
 */
export const plafondsApprobation = pgTable(
  "plafonds_approbation",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    montant: money("montant").notNull(),
    modifieParUserId: uuid("modifie_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [uniqueIndex("plafonds_approbation_role").on(t.organizationId, t.roleId), check("plafonds_approbation_montant", sql`${t.montant} >= 0`)],
);

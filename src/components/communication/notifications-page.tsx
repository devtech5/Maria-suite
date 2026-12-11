"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { marquerNotificationsLues } from "@/modules/communication/actions";
import type { NotificationAffichee } from "@/modules/communication/presentation-notifications";

import { ListeNotifications } from "./liste-notifications";

/** La page « Notifications » : la même liste que la cloche ; ouvrir une notification la marque lue. */
export function NotificationsDeLaPage({
  notifications,
  fuseau,
  maintenant,
}: {
  notifications: NotificationAffichee[];
  fuseau: string;
  maintenant: string;
}) {
  const [lues, setLues] = useState<ReadonlySet<string>>(new Set());
  const routeur = useRouter();
  const affichees = notifications.map((n) => (lues.has(n.id) ? { ...n, lue: true } : n));

  function ouvrir(n: NotificationAffichee) {
    if (n.lue) return;
    setLues((s) => new Set([...s, n.id]));
    void marquerNotificationsLues([n.id]).then(() => {
      if (!n.lien) routeur.refresh();
    });
  }

  return <ListeNotifications notifications={affichees} fuseau={fuseau} maintenant={maintenant} onOuvrir={ouvrir} />;
}

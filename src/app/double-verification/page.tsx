import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { CoqueAcces } from "@/components/coque/coque-acces";
import { Qr } from "@/components/visiteurs/qr";
import { exigerSession } from "@/lib/auth/dal";
import { etatDouble, secretEnAttente } from "@/lib/auth/double-verification";
import { adresseTotp } from "@/lib/auth/totp";
import { dateLocale, nomApplication } from "@/lib/reglages";

import { Activation, Demarrage, Retrait } from "./formulaires";

export const metadata: Metadata = { title: "Double vérification" };

/** Chacun règle la sienne. Hors de la coque, comme le mot de passe : rien d'autre à l'écran pendant qu'on scanne. */
export default async function PageDoubleVerification({ searchParams }: PageProps<"/double-verification">) {
  const active = await exigerSession();
  const etat = await etatDouble(active.userId);
  const scanner = (await searchParams).etape === "code";
  const secret = !etat.actifLe && scanner ? await secretEnAttente(active.userId) : null;
  if (scanner && !etat.actifLe && !secret) redirect("/double-verification");

  return (
    <CoqueAcces
      titre="Double vérification"
      sousTitre={
        etat.actifLe && !scanner
          ? `Active depuis le ${dateLocale({ dateStyle: "long" }).format(etat.actifLe)}. Codes de secours restants : ${etat.codesRestants}.`
          : "Après le mot de passe, la connexion demande un code affiché par votre téléphone. Un mot de passe volé ne suffit plus."
      }
    >
      {/* Après l'activation, l'écran garde les codes de secours affichés : la page ne change pas sous les yeux. */}
      {scanner ? (
        <Activation>
          {secret && (
            <div className="space-y-3">
              <p className="text-sm">
                Scannez ce code avec Google Authenticator, Microsoft Authenticator ou une application du même genre.
              </p>
              <Qr texte={adresseTotp(secret, active.email ?? active.nom, nomApplication())} titre="Code QR à scanner" className="mx-auto w-52 rounded-xl bg-white p-3" />
              <p className="text-sm text-[var(--encre-douce)]">
                Sur ce téléphone même, copiez plutôt cette clé : <span className="break-all font-mono text-[var(--encre)]">{secret.match(/.{1,4}/g)!.join(" ")}</span>
              </p>
            </div>
          )}
        </Activation>
      ) : etat.actifLe ? (
        <Retrait />
      ) : (
        <Demarrage />
      )}
      <p className="mt-6 text-center text-sm lg:text-left">
        <Link href="/" className="font-semibold text-marque-600 underline-offset-4 hover:underline">
          Retour à l&apos;accueil
        </Link>
      </p>
    </CoqueAcces>
  );
}

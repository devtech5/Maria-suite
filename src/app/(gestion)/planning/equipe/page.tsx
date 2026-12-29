import { redirect } from "next/navigation";

/** Le planning de l'équipe est devenu le planning commun : les anciens liens y mènent. */
export default function PageEquipe() {
  redirect("/planning");
}

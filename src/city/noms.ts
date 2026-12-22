import type { Usage } from "../sim/chantiers";

/** Type affiche et usage de chaque modele du kit. */
export const KIND: Record<string, { type: string; usage: Usage; named?: string }> = {
  tour_ceramique_h: { type: "Tour de bureaux", usage: "bureaux" }, tour_ceramique: { type: "Tour de bureaux", usage: "bureaux" },
  tour_verre: { type: "Tour de verre", usage: "bureaux" }, tour_decalee: { type: "Tour d'habitation", usage: "logements" },
  tour_ronde: { type: "Tour ronde", usage: "bureaux" }, lame: { type: "Immeuble-lame", usage: "bureaux" },
  plot: { type: "Tour d'habitation", usage: "logements" }, plot_h: { type: "Grande tour d'habitation", usage: "logements" },
  bureaux: { type: "Immeuble de bureaux", usage: "bureaux" }, terrasses: { type: "Résidence à terrasses", usage: "logements" },
  barre: { type: "Barre de logements", usage: "logements" }, bande: { type: "Maisons en bande", usage: "logements" },
  ilot: { type: "Îlot d'habitation", usage: "logements" }, entrepot: { type: "Ancien entrepôt", usage: "port" },
  canal: { type: "Maisons du canal", usage: "logements" }, beffroi: { type: "Beffroi", usage: "monument", named: "Beffroi du Halage" },
  marche: { type: "Marché couvert", usage: "monument", named: "Marché couvert du Halage" }, gradins: { type: "Résidence en gradins", usage: "logements" },
  ferme: { type: "Ferme verticale", usage: "ferme" }, halle: { type: "Halle portuaire", usage: "port" }, hangar: { type: "Hangar", usage: "port" },
  cuves: { type: "Cuves de stockage", usage: "port" }, conteneurs: { type: "Parc à conteneurs", usage: "port" }, silos: { type: "Silos à grain", usage: "port" },
  amphibie: { type: "Maison amphibie", usage: "marais" }, hameau: { type: "Hameau sur pilotis", usage: "marais" }, bassins: { type: "Bassins de culture", usage: "marais" },
};

const STREETS: Record<string, string[]> = {
  "quai-nord": ["quai de la Balise", "rue des Dockers", "quai aux Grains", "rue du Cabestan", "môle Nord"],
  verrieres: ["rue des Souffleurs", "allée du Sable", "rue de la Canne", "place du Four", "rue des Vitriers"],
  halage: ["rue des Tonneliers", "quai du Halage", "rue du Vieux-Pont", "place aux Cordes", "rue des Mariniers"],
  ferronnerie: ["avenue de la Forge", "rue de l'Enclume", "cours des Fondeurs", "rue du Laminoir", "place du Rivet"],
  solferine: ["rue des Alizés", "cours Solférine", "rue du Figuier", "passage des Jardins", "rue de la Citerne"],
  "bas-marais": ["digue du Héron", "chemin des Roseaux", "digue des Salines", "chemin de l'Aigrette", "canal du Butor"],
};
const OTHER = ["rue de l'Estuaire", "rue des Marées", "quai Neuf"];

/** Adresse stable d'un immeuble : meme rang, meme adresse. */
export function address(district: string, n: number, named?: string): string {
  if (named) return named;
  const list = STREETS[district] ?? OTHER;
  const road = list[n % list.length];
  return `${1 + Math.floor(n / list.length) * 2 + (n % 2)} ${road}`;
}

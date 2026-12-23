// Ported verbatim from doctor.html's own MEDIKAMENTE_LIST -- the Rezept
// tab's autocomplete suggestions. Just a curated starting list, not a
// pharmacy database: the doctor can still type any other name/dosage
// freely into the Medikament field.
export const MEDIKAMENTE_LIST = [
  { name: 'Paracetamol 500mg', cats: ['schmerz'] },
  { name: 'Ibuprofen 400mg', cats: ['schmerz', 'entzuendung'] },
  { name: 'Ibuprofen 600mg', cats: ['schmerz', 'entzuendung'] },
  { name: 'Novalgin 500mg', cats: ['schmerz'] },
  { name: 'Diclofenac 50mg', cats: ['schmerz', 'entzuendung'] },
  { name: 'Prednisolon 5mg', cats: ['entzuendung'] },
  { name: 'Cetirizin 10mg', cats: ['allergie'] },
  { name: 'Loratadin 10mg', cats: ['allergie'] },
  { name: 'Desloratadin 5mg', cats: ['allergie'] },
  { name: 'Aspirin 100mg', cats: ['sonstige'] },
  { name: 'Amoxicillin 500mg', cats: ['sonstige'] },
  { name: 'Amoxicillin/Clavulansäure 875/125mg', cats: ['sonstige'] },
  { name: 'Cefuroxim 500mg', cats: ['sonstige'] },
  { name: 'Pantoprazol 40mg', cats: ['sonstige'] },
  { name: 'Pantoprazol 20mg', cats: ['sonstige'] },
  { name: 'Omeprazol 20mg', cats: ['sonstige'] },
  { name: 'Metformin 850mg', cats: ['sonstige'] },
  { name: 'Ramipril 5mg', cats: ['sonstige'] },
  { name: 'Bisoprolol 5mg', cats: ['sonstige'] },
  { name: 'Simvastatin 20mg', cats: ['sonstige'] },
  { name: 'Atorvastatin 20mg', cats: ['sonstige'] },
  { name: 'L-Thyroxin 50mcg', cats: ['sonstige'] },
  { name: 'L-Thyroxin 100mcg', cats: ['sonstige'] },
  { name: 'Pregabalin 75mg', cats: ['sonstige'] },
  { name: 'Sertralin 50mg', cats: ['sonstige'] },
  { name: 'Mirtazapin 30mg', cats: ['sonstige'] },
  { name: 'Xylometazolin Nasenspray', cats: ['sonstige'] },
];

export const MEDIKAMENT_KATEGORIEN = [
  { value: 'alle', label: 'Alle Kategorien' },
  { value: 'schmerz', label: 'Schmerzmittel' },
  { value: 'entzuendung', label: 'Entzündungshemmer' },
  { value: 'allergie', label: 'Antihistaminika (Allergie)' },
  { value: 'sonstige', label: 'Sonstige' },
];

export function medikamenteForCategory(kategorie) {
  if (!kategorie || kategorie === 'alle') return MEDIKAMENTE_LIST;
  return MEDIKAMENTE_LIST.filter((m) => m.cats.includes(kategorie));
}

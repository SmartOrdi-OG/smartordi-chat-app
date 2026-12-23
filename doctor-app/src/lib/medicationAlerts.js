// First slice of a Clinical Decision Support System (CDSS) for the Rezept
// tab, ported verbatim from vendor/cdss-medication-alerts.js: non-blocking
// alerts for well-known drug-drug interactions and drug/allergy-class
// matches, scoped ONLY to doctor.html's own MEDIKAMENTE_LIST (a small,
// curated, known set -- not an open-ended claim to cover every possible
// medication). The doctor can always ignore an alert and print/send the
// Rezept anyway -- this only ever informs, never blocks.

const MED_INGREDIENT_KEYWORDS = [
  { id: 'paracetamol', label: 'Paracetamol', match: ['paracetamol'] },
  { id: 'ibuprofen', label: 'Ibuprofen', match: ['ibuprofen'] },
  { id: 'novalgin', label: 'Novalgin (Metamizol)', match: ['novalgin', 'metamizol'] },
  { id: 'diclofenac', label: 'Diclofenac', match: ['diclofenac'] },
  { id: 'prednisolon', label: 'Prednisolon', match: ['prednisolon'] },
  { id: 'cetirizin', label: 'Cetirizin', match: ['cetirizin'] },
  { id: 'loratadin', label: 'Loratadin', match: ['loratadin'] },
  { id: 'desloratadin', label: 'Desloratadin', match: ['desloratadin'] },
  { id: 'aspirin', label: 'Aspirin (ASS)', match: ['aspirin', 'acetylsalicyl'] },
  { id: 'amoxicillin', label: 'Amoxicillin', match: ['amoxicillin'] },
  { id: 'cefuroxim', label: 'Cefuroxim', match: ['cefuroxim'] },
  { id: 'pantoprazol', label: 'Pantoprazol', match: ['pantoprazol'] },
  { id: 'omeprazol', label: 'Omeprazol', match: ['omeprazol'] },
  { id: 'metformin', label: 'Metformin', match: ['metformin'] },
  { id: 'ramipril', label: 'Ramipril', match: ['ramipril'] },
  { id: 'bisoprolol', label: 'Bisoprolol', match: ['bisoprolol'] },
  { id: 'simvastatin', label: 'Simvastatin', match: ['simvastatin'] },
  { id: 'atorvastatin', label: 'Atorvastatin', match: ['atorvastatin'] },
  { id: 'lthyroxin', label: 'L-Thyroxin', match: ['l-thyroxin', 'thyroxin'] },
  { id: 'pregabalin', label: 'Pregabalin', match: ['pregabalin'] },
  { id: 'sertralin', label: 'Sertralin', match: ['sertralin'] },
  { id: 'mirtazapin', label: 'Mirtazapin', match: ['mirtazapin'] },
  { id: 'xylometazolin', label: 'Xylometazolin', match: ['xylometazolin'] },
];

const MED_INTERACTIONS = [
  { a: 'ibuprofen', b: 'diclofenac', note: 'Zwei NSAR gleichzeitig – erhöhtes Risiko für Magen-Darm-Blutungen und Nierenschäden.' },
  { a: 'ibuprofen', b: 'aspirin', note: 'Ibuprofen kann die thrombozytenaggregationshemmende Wirkung von niedrig dosiertem Aspirin abschwächen; zusätzlich erhöhtes Blutungsrisiko.' },
  { a: 'diclofenac', b: 'aspirin', note: 'Zwei NSAR gleichzeitig – erhöhtes Risiko für Magen-Darm-Blutungen.' },
  { a: 'ibuprofen', b: 'ramipril', note: 'NSAR können die blutdrucksenkende Wirkung von ACE-Hemmern abschwächen und das Risiko einer Nierenfunktionsstörung erhöhen.' },
  { a: 'diclofenac', b: 'ramipril', note: 'NSAR können die blutdrucksenkende Wirkung von ACE-Hemmern abschwächen und das Risiko einer Nierenfunktionsstörung erhöhen.' },
  { a: 'aspirin', b: 'ramipril', note: 'NSAR/Aspirin können die blutdrucksenkende Wirkung von ACE-Hemmern abschwächen, insbesondere in höherer Dosierung.' },
  { a: 'ibuprofen', b: 'bisoprolol', note: 'NSAR können die blutdrucksenkende Wirkung von Betablockern abschwächen.' },
  { a: 'diclofenac', b: 'bisoprolol', note: 'NSAR können die blutdrucksenkende Wirkung von Betablockern abschwächen.' },
  { a: 'aspirin', b: 'bisoprolol', note: 'NSAR/Aspirin können die blutdrucksenkende Wirkung von Betablockern abschwächen, insbesondere in höherer Dosierung.' },
  { a: 'ibuprofen', b: 'sertralin', note: 'Kombination von NSAR und SSRI erhöht das Risiko für Magen-Darm-Blutungen.' },
  { a: 'diclofenac', b: 'sertralin', note: 'Kombination von NSAR und SSRI erhöht das Risiko für Magen-Darm-Blutungen.' },
  { a: 'aspirin', b: 'sertralin', note: 'Kombination von NSAR/Aspirin und SSRI erhöht das Risiko für Magen-Darm-Blutungen.' },
  { a: 'lthyroxin', b: 'pantoprazol', note: 'Protonenpumpenhemmer können die Aufnahme von L-Thyroxin verringern – zeitversetzte Einnahme (mind. 30–60 Min. Abstand) empfohlen.' },
  { a: 'lthyroxin', b: 'omeprazol', note: 'Protonenpumpenhemmer können die Aufnahme von L-Thyroxin verringern – zeitversetzte Einnahme (mind. 30–60 Min. Abstand) empfohlen.' },
  { a: 'prednisolon', b: 'ibuprofen', note: 'NSAR + Kortikosteroid gleichzeitig – deutlich erhöhtes Risiko für Magen-Darm-Blutungen und -Geschwüre.' },
  { a: 'prednisolon', b: 'diclofenac', note: 'NSAR + Kortikosteroid gleichzeitig – deutlich erhöhtes Risiko für Magen-Darm-Blutungen und -Geschwüre.' },
  { a: 'prednisolon', b: 'aspirin', note: 'NSAR/Aspirin + Kortikosteroid gleichzeitig – deutlich erhöhtes Risiko für Magen-Darm-Blutungen und -Geschwüre.' },
  { a: 'prednisolon', b: 'metformin', note: 'Kortikosteroide können den Blutzucker erhöhen und die blutzuckersenkende Wirkung von Metformin abschwächen – Blutzuckerkontrolle beachten.' },
  { a: 'novalgin', b: 'ibuprofen', note: 'Kombination mehrerer Schmerzmittel – erhöhtes Risiko für Nieren- und Magen-Darm-Nebenwirkungen.' },
  { a: 'novalgin', b: 'diclofenac', note: 'Kombination mehrerer Schmerzmittel – erhöhtes Risiko für Nieren- und Magen-Darm-Nebenwirkungen.' },
  { a: 'novalgin', b: 'aspirin', note: 'Kombination mehrerer Schmerzmittel – erhöhtes Risiko für Nieren- und Magen-Darm-Nebenwirkungen.' },
  { a: 'pregabalin', b: 'mirtazapin', note: 'Beide wirken dämpfend auf das Zentralnervensystem – verstärkte Müdigkeit/Schwindel möglich, besonders zu Behandlungsbeginn.' },
];

// Drug -> keywords to look for in the patient's free-text allergie field.
const MED_ALLERGY_CLASSES = [
  { id: 'amoxicillin', keywords: ['penicillin', 'penizillin', 'amoxicillin'] },
  { id: 'cefuroxim', keywords: ['penicillin', 'penizillin', 'cephalosporin', 'cefuroxim'] },
  { id: 'aspirin', keywords: ['aspirin', 'ass', 'nsar', 'acetylsalicyl'] },
  { id: 'ibuprofen', keywords: ['nsar', 'ibuprofen'] },
  { id: 'diclofenac', keywords: ['nsar', 'diclofenac'] },
];

// Combines the patient's free-text allergie field with their structured
// Anamnese answers into one string for detectMedicationAlerts() below.
// `rec` must include .allergie and .anamnese (the anamnese jsonb blob).
export function deriveAllergyText(rec) {
  const parts = [];
  if (rec && rec.allergie) parts.push(rec.allergie);
  const an = rec && rec.anamnese;
  if (an) {
    if (an['an.common.allergie.penizillin']) parts.push('Penizillin');
    if (an['an.common.allergie.aspirin']) parts.push('Aspirin/NSAR');
    if (an['an.common.allergie.latex']) parts.push('Latex');
    if (an['an.common.allergie.kontrastmittel']) parts.push('Kontrastmittel');
    if (an['an.common.allergie.weitere']) parts.push(an['an.common.allergie.weitere']);
  }
  return parts.join(', ');
}

function medLabel(id) {
  const m = MED_INGREDIENT_KEYWORDS.find((k) => k.id === id);
  return m ? m.label : id;
}

// drugTexts: array of the Rezept form's free-text medication field values.
// allergieText: the current patient's combined allergy text (may be empty).
// Returns [{type:'interaction'|'allergy', text}], or [] if nothing matched
// -- an empty result means "nothing in this small known list matched", not
// "verified safe".
export function detectMedicationAlerts(drugTexts, allergieText) {
  const lowerTexts = (drugTexts || []).filter(Boolean).map((t) => t.toLowerCase());
  const foundIds = MED_INGREDIENT_KEYWORDS
    .filter((k) => lowerTexts.some((t) => k.match.some((m) => t.includes(m))))
    .map((k) => k.id);

  const alerts = [];
  MED_INTERACTIONS.forEach((inter) => {
    if (foundIds.includes(inter.a) && foundIds.includes(inter.b)) {
      alerts.push({ type: 'interaction', text: medLabel(inter.a) + ' + ' + medLabel(inter.b) + ': ' + inter.note });
    }
  });

  const allergieLower = (allergieText || '').trim().toLowerCase();
  if (allergieLower) {
    MED_ALLERGY_CLASSES.forEach((ac) => {
      if (foundIds.includes(ac.id) && ac.keywords.some((k) => allergieLower.includes(k))) {
        alerts.push({ type: 'allergy', text: medLabel(ac.id) + ': mögliche Allergie/Unverträglichkeit laut Patientenakte ("' + (allergieText || '').trim() + '").' });
      }
    });
  }
  return alerts;
}

import { ICD10_CODES } from './icd10Data';

// Mirrors vendor/icd10.js's searchIcd10() -- matches free text against
// either the code or its German label. Code-prefix matches are ranked
// before label matches so typing a real code (e.g. "J06") surfaces it
// immediately instead of it getting buried under text matches.
export function searchIcd10(query, limit) {
  limit = limit || 20;
  const q = (query || '').trim().toLowerCase();
  if (!q) return [];
  const codeMatches = [];
  const labelMatches = [];
  for (let i = 0; i < ICD10_CODES.length; i++) {
    const code = ICD10_CODES[i][0];
    const label = ICD10_CODES[i][1];
    if (code.toLowerCase().startsWith(q)) codeMatches.push(ICD10_CODES[i]);
    else if (label.toLowerCase().includes(q)) labelMatches.push(ICD10_CODES[i]);
  }
  return codeMatches.concat(labelMatches).slice(0, limit);
}

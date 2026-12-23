import { sb } from './supabase';

// Mirrors vendor/kartei-signature.js's persistSignature()/saveStaffSignature()
// (vendor/staff-accounts.js) -- a doctor's own signature/stamp
// (supabase/phase23_staff_signature_stamp.sql), always the CALLER's own
// staff_profiles row, never another staff member's.
export async function saveStaffSignature(staffId, fields) {
  const { error } = await sb.from('staff_profiles').update(fields).eq('id', staffId);
  if (error) { console.error('saveStaffSignature failed', error); throw error; }
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => resolve(ev.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Mirrors vendor/kartei-signature.js's removeStempelBackground() verbatim --
// a photographed stamp is almost always dark ink on white/light paper, so
// fading near-white pixels to transparent (with a soft band, not a hard
// cutoff, so anti-aliased ink edges don't turn jagged) keeps just the ink
// instead of covering part of the PDF underneath it with an opaque white
// rectangle. Only helps when photographed against a plain light surface --
// can't separate ink from a colored or shadowed background.
export function removeStempelBackground(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const brightness = (d[i] + d[i + 1] + d[i + 2]) / 3;
          if (brightness > 235) d[i + 3] = 0;
          else if (brightness > 190) d[i + 3] = Math.round(d[i + 3] * (235 - brightness) / 45);
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

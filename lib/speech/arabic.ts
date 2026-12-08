/** Normalizes Arabic/English text so voice commands match despite spelling variants. */
export function normalizeArabic(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // diacritics, tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/['\u2019]/g, '') // what's -> whats
    .replace(/[\u060C\u061B\u061F\u066A-\u066D]/g, ' ') // Arabic punctuation
    .replace(/[^\u0600-\u06FFa-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

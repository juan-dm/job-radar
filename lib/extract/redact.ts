/**
 * Removes email addresses and phone numbers from a listing before it's
 * sent to the model. Gemini's free-tier terms say not to send personal
 * information (docs/decisions.md, "Gemini's free tier gets only public
 * job listings"). Names stay: finding them reliably would take the AI.
 *
 * Phone numbers are matched only when they're clearly phone numbers: an
 * international prefix (+44, 0049) or a label (Tel., Phone, Telefon,
 * Téléphone, Teléfono). Salaries, dates and "0-2 years" must survive.
 */
const EMAIL = /[\w.%+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}/gi;
/** "+44 20 7946 0958", "+49 (0)30 123456", "0033 1 23 45 67 89" */
const PHONE_INTERNATIONAL = /(\+|\b00)\d[\d ().\/-]{6,}\d/g;
/** "Tel.: 089 1234 567", "Phone: (020) 7946 0958", "Téléphone : 01 23 45 67 89" */
const PHONE_LABELLED =
  /(\b(tel|phone|telefon|telephone|telefono|mobile|mobil|handy)|t[eé]l[eé]phone|tel[eé]fono)[a-zé.]*\s*:?\s*\+?[\d(][\d ().\/-]{6,}\d/gi;

export function redact(text: string): string {
  return text
    .replace(EMAIL, "[email removed]")
    .replace(PHONE_LABELLED, "[phone removed]")
    .replace(PHONE_INTERNATIONAL, "[phone removed]");
}

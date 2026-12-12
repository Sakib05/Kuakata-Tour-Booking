/**
 * Ticket ID = the booking reference printed on every ticket: `KT26-` + 6 random characters from a 32-character alphabet
 * without look-alikes (no 0/O, 1/I). Never sequential, 32^6 (about 1.07 billion) possibilities.
 */
export const TICKET_ID_EXAMPLE = "KT26-7QH4ZM";

/**
 * Whatever a passenger typed -> canonical `KT26-XXXXXX`, or null when it can never be a valid Ticket ID.
 * Tolerates lower case, spaces and a missing hyphen / prefix. Shared by the browser (instant feedback) and the API.
 */
export function normalizeTicketId(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 40) return null;
  let c = input.replace(/[\s-]+/g, "").toUpperCase();
  if (/^[A-HJ-NP-Z2-9]{6}$/.test(c)) c = `KT26${c}`;
  const m = /^KT26([A-HJ-NP-Z2-9]{6})$/.exec(c);
  return m ? `KT26-${m[1]}` : null;
}

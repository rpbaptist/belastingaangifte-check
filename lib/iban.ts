// IBAN validity (ISO 13616). Established in code, so the extraction prompt does not ask the
// model to judge its own reading: a flagged wrong IBAN beats a plausible invented one (ADR 0008).

const DUTCH_IBAN_LENGTH = 18;

// Two letters, two check digits, then the national part. The Dutch pattern is tried first and
// ignores length, so a Dutch IBAN that lost or gained a digit is still recognised as one.
const DUTCH_IBAN_SHAPE = /^NL\d{2}[A-Z]{4}\d+$/;
const IBAN_SHAPE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

// Mod 97 over the rearranged IBAN, digit by digit: the full number exceeds a safe integer.
function hasValidChecksum(iban: string): boolean {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    for (const digit of parseInt(char, 36).toString()) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

/**
 * True when a rekeningnummer has the shape of an IBAN but cannot be one. Anything else — a
 * broker username, a masked number, a polisnummer — carries no checksum and is never judged.
 */
export function isInvalidIban(accountNumber: string): boolean {
  const iban = accountNumber.replace(/\s/g, "").toUpperCase();
  if (DUTCH_IBAN_SHAPE.test(iban)) {
    return iban.length !== DUTCH_IBAN_LENGTH || !hasValidChecksum(iban);
  }
  return IBAN_SHAPE.test(iban) && !hasValidChecksum(iban);
}

/**
 * Client-side Kenyan phone helpers (mirrors server phone.js).
 * Formats display as the user types and validates 07/01/254/+254 numbers.
 */

/**
 * Inserts spaces for readability: 07XX XXX XXXX (or similar digit groups).
 * AI-assisted: strips non-digits then rebuilds a spaced display string.
 */
export function formatPhoneDisplay(value) {
  const digits = String(value || "").replace(/\D/g, "");

  // International 254… — show as 2547 XXX XXX XX style chunks
  if (digits.startsWith("254") && digits.length > 3) {
    const rest = digits.slice(3, 12);
    let display = "254";
    if (rest.length > 0) display += rest.slice(0, 1);
    if (rest.length > 1) display += " " + rest.slice(1, 4);
    if (rest.length > 4) display += " " + rest.slice(4, 7);
    if (rest.length > 7) display += " " + rest.slice(7, 9);
    return display.trim();
  }

  // Local 07XX / 01XX — spaces after 4th and 7th digits
  let display = digits.slice(0, 4);
  if (digits.length > 4) display += " " + digits.slice(4, 7);
  if (digits.length > 7) display += " " + digits.slice(7, 10);
  return display;
}

/**
 * Normalizes to 254XXXXXXXXX or returns a validation error.
 */
export function formatPhoneNumber(phone) {
  if (phone === undefined || phone === null || String(phone).trim() === "") {
    return { success: false, error: "Phone number is required." };
  }

  const raw = String(phone);

  if (!/^\+?[\d\s\-()]+$/.test(raw.trim())) {
    return {
      success: false,
      error:
        "Phone number must contain only digits, spaces, dashes, or a leading +.",
    };
  }

  let cleaned = raw.trim().replace(/[\s\-()]/g, "");

  if (cleaned.startsWith("+")) {
    cleaned = cleaned.slice(1);
  }

  if (cleaned.length === 10 && cleaned.startsWith("0")) {
    cleaned = `254${cleaned.slice(1)}`;
  }

  if (cleaned.length < 12) {
    return {
      success: false,
      error:
        "Phone number too short. Must be 10 digits (07XX) or 12 digits (254XX).",
    };
  }

  if (cleaned.length > 12) {
    return {
      success: false,
      error:
        "Phone number too long. Must be 10 digits (07XX) or 12 digits (254XX).",
    };
  }

  if (!/^254[17]\d{8}$/.test(cleaned)) {
    return {
      success: false,
      error: "Invalid Kenyan phone number. Must start with 07, 01, or 254.",
    };
  }

  return { success: true, formatted: cleaned };
}

export function isValidKenyanPhone(phone) {
  return formatPhoneNumber(phone).success === true;
}

/**
 * Masks 2547****5678 style — first 4 and last 4 digits visible.
 */
export function maskPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 8) return digits || "-";
  return digits.slice(0, 4) + "****" + digits.slice(-4);
}

/**
 * Pretty local display from a stored 254… number: 0712 345 678
 */
export function toLocalDisplay(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  let local = digits;
  if (digits.startsWith("254") && digits.length === 12) {
    local = "0" + digits.slice(3);
  }
  return formatPhoneDisplay(local);
}

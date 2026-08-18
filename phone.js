/**
 * Kenyan phone number helpers: normalize common local/international formats
 * into 254XXXXXXXXX, or return a clear validation error.
 */

/**
 * Turns a raw Kenyan phone string into 254XXXXXXXXX (Safaricom 07xx / 01xx).
 * Returns { success, formatted } on success or { success: false, error } on failure.
 */
function formatPhoneNumber(phone) {
  // Empty / missing input
  if (phone === undefined || phone === null || String(phone).trim() === "") {
    return { success: false, error: "Phone number is required." };
  }

  const raw = String(phone);

  // Only digits, spaces, dashes, parentheses, or a leading + are allowed
  if (!/^\+?[\d\s\-()]+$/.test(raw.trim())) {
    return {
      success: false,
      error:
        "Phone number must contain only digits, spaces, dashes, or a leading +.",
    };
  }

  // Strip spaces, dashes, and parentheses; keep digits and a leading +
  let cleaned = raw.trim().replace(/[\s\-()]/g, "");

  // Drop international + so we can treat +254... like 254...
  if (cleaned.startsWith("+")) {
    cleaned = cleaned.slice(1);
  }

  // Local 07XX / 01XX (10 digits) -> prefix country code 254
  if (cleaned.length === 10 && cleaned.startsWith("0")) {
    cleaned = `254${cleaned.slice(1)}`;
  }

  // Too short after cleaning (not 10 local or 12 international digits)
  if (cleaned.length < 12) {
    return {
      success: false,
      error:
        "Phone number too short. Must be 10 digits (07XX) or 12 digits (254XX).",
    };
  }

  // Too long for a Kenyan MSISDN
  if (cleaned.length > 12) {
    return {
      success: false,
      error:
        "Phone number too long. Must be 10 digits (07XX) or 12 digits (254XX).",
    };
  }

  // Must be 254 + Safaricom prefix 7 or 1 + 8 more digits
  if (!/^254[17]\d{8}$/.test(cleaned)) {
    return {
      success: false,
      error: "Invalid Kenyan phone number. Must start with 07, 01, or 254.",
    };
  }

  return { success: true, formatted: cleaned };
}

/**
 * Quick boolean check: true if formatPhoneNumber would succeed.
 */
function isValidKenyanPhone(phone) {
  return formatPhoneNumber(phone).success === true;
}

module.exports = {
  formatPhoneNumber,
  isValidKenyanPhone,
};

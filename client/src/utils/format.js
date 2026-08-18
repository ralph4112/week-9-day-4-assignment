/**
 * Shared money / date formatters for the payment UI.
 */

export function formatKes(amount, { withDecimals = false } = {}) {
  const value = Number(amount) || 0;
  if (withDecimals) {
    return `KES ${value.toLocaleString("en-KE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `KES ${value.toLocaleString("en-KE")}`;
}

/**
 * Formats createdAt as "May 4, 2026 2:30 PM".
 */
export function formatPaymentDate(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "-";

  const datePart = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timePart = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return `${datePart} ${timePart}`;
}

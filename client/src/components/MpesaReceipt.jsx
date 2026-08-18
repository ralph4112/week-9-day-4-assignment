import { useState } from "react";
import { maskPhone } from "../utils/phone";
import { formatKes, formatPaymentDate } from "../utils/format";

/**
 * Bonus: M-Pesa-style receipt card with share-to-clipboard.
 */
export default function MpesaReceipt({ payment }) {
  const [copied, setCopied] = useState(false);

  if (!payment) return null;

  const fields = [
    {
      label: "Transaction ID",
      value: payment.mpesaReceiptNumber || "-",
    },
    {
      label: "Amount",
      value: formatKes(payment.amount, { withDecimals: true }),
    },
    {
      label: "Paid to",
      value: payment.accountReference || "PayLink",
    },
    {
      label: "Phone",
      value: maskPhone(payment.phoneNumber),
    },
    {
      label: "Date",
      value: formatPaymentDate(payment.createdAt || payment.updatedAt),
    },
    {
      label: "Status",
      value: "Completed",
      isStatus: true,
    },
  ];

  /**
   * Builds a plain-text receipt and copies it for sharing via SMS / chat.
   * AI-assisted: uses the Clipboard API with a short “Copied!” feedback state.
   */
  async function handleShare() {
    const lines = [
      "M-Pesa Payment Receipt",
      "----------------------",
      ...fields.map((f) => `${f.label}: ${f.value}`),
    ];
    const text = lines.join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers / insecure contexts
      window.prompt("Copy receipt text:", text);
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-md">
      {/* Green M-Pesa-style header */}
      <div className="bg-[#4CAF50] px-4 py-3 text-center">
        <h3 className="text-base font-semibold tracking-wide text-white">
          M-Pesa Payment Receipt
        </h3>
      </div>

      <dl className="divide-y divide-slate-100 px-4 py-1">
        {fields.map((field) => (
          <div
            key={field.label}
            className="flex items-center justify-between gap-4 py-2.5 text-sm"
          >
            <dt className="text-slate-500">{field.label}</dt>
            <dd className="flex items-center gap-1.5 font-medium text-slate-900">
              {field.isStatus && (
                <span
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-green-100 text-green-600"
                  aria-hidden="true"
                >
                  <svg
                    className="h-3.5 w-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={3}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </span>
              )}
              <span className={field.isStatus ? "text-green-700" : ""}>
                {field.value}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="border-t border-slate-100 p-3">
        <button
          type="button"
          onClick={handleShare}
          className="w-full rounded-lg border border-[#4CAF50] bg-white px-3 py-2 text-sm font-semibold text-[#4CAF50] transition hover:bg-green-50"
        >
          {copied ? "Copied!" : "Share Receipt"}
        </button>
      </div>
    </div>
  );
}

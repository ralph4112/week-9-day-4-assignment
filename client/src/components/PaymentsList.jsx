import { useCallback, useEffect, useState } from "react";
import { maskPhone } from "../utils/phone";
import { formatKes, formatPaymentDate } from "../utils/format";
import { fetchJson } from "../utils/api";

const badgeColors = {
  completed: "bg-green-600 text-white",
  pending: "bg-yellow-200 text-yellow-900",
  failed: "bg-red-600 text-white",
  cancelled: "bg-gray-300 text-gray-800",
};

/**
 * Fetches GET /api/payments and renders a table with masked phones,
 * formatted amounts, and color-coded status badges.
 */
export default function PaymentsList({ refreshKey = 0 }) {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { res, json } = await fetchJson("/api/payments");
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load payments");
      }
      // Newest first (API already sorts; keep a client sort as backup)
      const sorted = [...(json.payments || [])].sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
      setPayments(sorted);
    } catch (err) {
      setError(err.message || "Failed to load payments");
      setPayments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch on mount and whenever the parent bumps refreshKey after a payment
  useEffect(() => {
    loadPayments();
  }, [loadPayments, refreshKey]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-3 py-12 text-slate-600">
        <div
          className="h-6 w-6 rounded-full border-2 border-slate-200 border-t-green-600 animate-spin"
          aria-hidden="true"
        />
        <span className="text-sm">Loading payments…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error}
        <button
          type="button"
          onClick={loadPayments}
          className="ml-3 underline"
        >
          Retry
        </button>
      </div>
    );
  }

  if (payments.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-slate-500">
        No payments yet
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Date</th>
            <th className="px-4 py-3 font-semibold">Phone</th>
            <th className="px-4 py-3 font-semibold">Amount</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Receipt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {payments.map((payment) => {
            const status = String(payment.status || "pending").toLowerCase();
            const badge =
              badgeColors[status] || "bg-gray-100 text-gray-800";
            const label =
              status.charAt(0).toUpperCase() + status.slice(1);

            return (
              <tr key={payment.id} className="hover:bg-slate-50/80">
                <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                  {formatPaymentDate(payment.createdAt)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-800">
                  {maskPhone(payment.phoneNumber)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-medium">
                  {formatKes(payment.amount)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge}`}
                  >
                    {label}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-700">
                  {payment.mpesaReceiptNumber || "-"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

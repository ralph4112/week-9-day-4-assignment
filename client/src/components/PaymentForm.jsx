import { useEffect, useRef, useState } from "react";
import {
  formatPhoneDisplay,
  formatPhoneNumber,
  isValidKenyanPhone,
  toLocalDisplay,
} from "../utils/phone";
import { formatKes } from "../utils/format";
import { fetchJson } from "../utils/api";
import MpesaReceipt from "./MpesaReceipt";

/**
 * Full payment UI: form → waiting/spinner + poll → success or failure.
 * Props:
 *  - fixedAmount (optional): locks amount as a large read-only KES value
 *  - onPaymentSettled (optional): callback so the parent can refresh the list
 */
export default function PaymentForm({ fixedAmount, onPaymentSettled }) {
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState(
    fixedAmount != null ? String(fixedAmount) : ""
  );
  const [phoneTouchedLong, setPhoneTouchedLong] = useState(false);
  const [apiError, setApiError] = useState("");
  const [amountError, setAmountError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // form | processing | success | failure
  const [screen, setScreen] = useState("form");
  const [payment, setPayment] = useState(null);
  const [failureMessage, setFailureMessage] = useState("");
  const [isMock, setIsMock] = useState(false);

  // Keep interval + poll count across renders without re-creating timers
  const pollTimerRef = useRef(null);
  const pollCountRef = useRef(0);

  const numericAmount =
    fixedAmount != null ? Number(fixedAmount) : Number(amount);
  const phoneValid = isValidKenyanPhone(phone);
  const digitsTyped = phone.replace(/\D/g, "").length;

  // Show inline phone error only after the user has typed 10+ characters
  useEffect(() => {
    if (digitsTyped >= 10) {
      setPhoneTouchedLong(true);
    }
  }, [digitsTyped]);

  function clearPolling() {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    pollCountRef.current = 0;
  }

  // Clean up the polling interval if the component unmounts mid-payment
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  function resetForm() {
    clearPolling();
    setScreen("form");
    setPayment(null);
    setFailureMessage("");
    setApiError("");
    setAmountError("");
    setSubmitting(false);
    setIsMock(false);
    setPhone("");
    setPhoneTouchedLong(false);
    if (fixedAmount == null) {
      setAmount("");
    }
  }

  /**
   * Polls GET /api/payments/:id/poll every 3s, up to 40 times (~2 minutes).
   * AI-assisted: uses refs so the interval callback always sees the latest
   * payment id without restarting the timer on every render.
   */
  function startPolling(paymentId) {
    clearPolling();
    pollCountRef.current = 0;

    pollTimerRef.current = setInterval(async () => {
      pollCountRef.current += 1;

      if (pollCountRef.current > 40) {
        clearPolling();
        setFailureMessage(
          "Payment request timed out. Please try again."
        );
        setScreen("failure");
        return;
      }

      try {
        const { res, json } = await fetchJson(`/api/payments/${paymentId}/poll`);

        if (!res.ok || !json.success) {
          return;
        }

        const data = json.data;
        setPayment(data);

        if (data.status === "completed") {
          clearPolling();
          setScreen("success");
          onPaymentSettled?.(data);
        } else if (data.status === "failed" || data.status === "cancelled") {
          clearPolling();
          setFailureMessage(
            data.resultDesc || "Payment was not completed."
          );
          setScreen("failure");
          onPaymentSettled?.(data);
        }
      } catch {
        // Keep polling on transient network blips
      }
    }, 3000);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setApiError("");
    setAmountError("");

    if (!phoneValid) {
      setPhoneTouchedLong(true);
      return;
    }

    if (
      !Number.isInteger(numericAmount) ||
      numericAmount < 1 ||
      numericAmount > 150000
    ) {
      setAmountError("Amount must be between 1 and 150,000 KES");
      return;
    }

    const phoneResult = formatPhoneNumber(phone);
    setSubmitting(true);

    try {
      const { res, json } = await fetchJson("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: phoneResult.formatted,
          amount: numericAmount,
          accountReference: "PayLink",
          transactionDesc: "Payment",
        }),
      });

      if (!res.ok || !json.success) {
        setApiError(json.error || "Could not start payment. Try again.");
        setSubmitting(false);
        return;
      }

      const created = {
        id: json.data.paymentId || json.data.id,
        phoneNumber: json.data.phoneNumber || phoneResult.formatted,
        amount: json.data.amount ?? numericAmount,
        status: json.data.status || "pending",
        accountReference: "PayLink",
        mpesaReceiptNumber: null,
        resultDesc: null,
        createdAt: new Date().toISOString(),
      };

      setPayment(created);
      setIsMock(Boolean(json.data.mock));
      setScreen("processing");
      setSubmitting(false);
      startPolling(created.id);
    } catch {
      setApiError("Network error. Is the Express server running on port 3000?");
      setSubmitting(false);
    }
  }

  function handlePhoneChange(event) {
    setPhone(formatPhoneDisplay(event.target.value));
  }

  // —— Processing: waiting for M-Pesa PIN on the phone ——
  if (screen === "processing" && payment) {
    return (
      <div className="w-full max-w-md mx-auto text-center space-y-6 py-4">
        <div className="flex justify-center">
          {/* CSS spinner: spinning circular border */}
          <div
            className="h-14 w-14 rounded-full border-4 border-green-200 border-t-green-600 animate-spin"
            aria-hidden="true"
          />
        </div>
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Waiting for payment...
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Payment prompt sent. Please check your phone and enter your M-Pesa
            PIN.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-left text-sm space-y-2">
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Phone</span>
            <span className="font-medium">
              {toLocalDisplay(payment.phoneNumber)}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Amount</span>
            <span className="font-medium">{formatKes(payment.amount)}</span>
          </div>
        </div>
        {isMock && (
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              className="rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700"
              onClick={async () => {
                await fetch("/api/mpesa/simulate-callback", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    paymentId: payment.id,
                    success: true,
                  }),
                });
              }}
            >
              Simulate success (local)
            </button>
            <button
              type="button"
              className="rounded-lg bg-slate-200 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-300"
              onClick={async () => {
                await fetch("/api/mpesa/simulate-callback", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    paymentId: payment.id,
                    success: false,
                  }),
                });
              }}
            >
              Simulate cancel (local)
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={resetForm}
          className="text-sm text-slate-600 underline underline-offset-2 hover:text-slate-900"
        >
          Cancel and go back
        </button>
      </div>
    );
  }

  // —— Success ——
  if (screen === "success" && payment) {
    return (
      <div className="w-full max-w-md mx-auto text-center space-y-6 py-4">
        <div className="flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-600">
            <svg
              className="h-9 w-9"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
        </div>
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Payment Successful
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Your payment of {formatKes(payment.amount)} has been received.
          </p>
        </div>

        {/* Bonus: M-Pesa-style receipt card */}
        <MpesaReceipt payment={payment} />

        <div className="rounded-lg border border-slate-200 bg-white p-4 text-left text-sm space-y-2">
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">M-Pesa Receipt</span>
            <span className="font-medium">
              {payment.mpesaReceiptNumber || "-"}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Amount</span>
            <span className="font-medium">{formatKes(payment.amount)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Phone</span>
            <span className="font-medium">
              {toLocalDisplay(payment.phoneNumber)}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Status</span>
            <span className="font-medium text-green-600">Confirmed</span>
          </div>
        </div>

        <button
          type="button"
          onClick={resetForm}
          className="w-full rounded-lg bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700"
        >
          Make Another Payment
        </button>
      </div>
    );
  }

  // —— Failure ——
  if (screen === "failure") {
    return (
      <div className="w-full max-w-md mx-auto text-center space-y-6 py-4">
        <div className="flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600">
            <svg
              className="h-9 w-9"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </div>
        </div>
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Payment Failed
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {failureMessage || "Payment was not completed."}
          </p>
        </div>
        <button
          type="button"
          onClick={resetForm}
          className="w-full rounded-lg bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700"
        >
          Try Again
        </button>
      </div>
    );
  }

  // —— Form ——
  const showPhoneError = phoneTouchedLong && !phoneValid;
  const buttonAmountLabel = Number.isFinite(numericAmount) && numericAmount > 0
    ? formatKes(numericAmount)
    : "KES …";

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-md mx-auto space-y-5"
      noValidate
    >
      <div>
        <label
          htmlFor="phone"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          Phone number
        </label>
        <input
          id="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0712 345 678"
          value={phone}
          onChange={handlePhoneChange}
          className={`w-full rounded-lg border px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-green-500 ${
            showPhoneError
              ? "border-red-400 bg-red-50"
              : "border-slate-300 bg-white"
          }`}
        />
        {showPhoneError && (
          <p className="mt-1.5 text-sm text-red-600">
            Enter a valid Kenyan phone number (e.g., 0712 345 678)
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="amount"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          Amount
        </label>
        {fixedAmount != null ? (
          <p className="text-3xl font-bold tracking-tight text-slate-900">
            {formatKes(fixedAmount)}
          </p>
        ) : (
          // Relative wrapper + absolute KES prefix (assignment hint)
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm font-semibold text-slate-500">
              KES
            </span>
            <input
              id="amount"
              type="number"
              min="1"
              max="150000"
              step="1"
              placeholder="1500"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-14 pr-3 text-base outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>
        )}
        {amountError && (
          <p className="mt-1.5 text-sm text-red-600">{amountError}</p>
        )}
      </div>

      {apiError && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          role="alert"
        >
          {apiError}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className={`w-full rounded-lg bg-green-600 px-4 py-3 font-semibold text-white transition hover:bg-green-700 ${
          submitting ? "cursor-not-allowed opacity-50" : ""
        }`}
      >
        {submitting ? "Sending prompt…" : `Pay ${buttonAmountLabel}`}
      </button>

      <p className="text-center text-xs text-slate-500">
        You will receive an M-Pesa prompt on your phone to confirm the payment.
      </p>
    </form>
  );
}

import { useState } from "react";
import PaymentForm from "./components/PaymentForm";
import PaymentsList from "./components/PaymentsList";

/**
 * App shell: payment form on the left/top, payments history below.
 */
export default function App() {
  const [listRefreshKey, setListRefreshKey] = useState(0);

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6 lg:px-8">
      <header className="mx-auto mb-8 max-w-4xl text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-green-700">
          PayLink
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          M-Pesa Payment
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Week 9 Day 4 — STK Push form, live status polling, and payment history
        </p>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-10">
        <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-6 shadow-sm backdrop-blur sm:p-8">
          <h2 className="mb-6 text-lg font-semibold text-slate-800">
            Make a payment
          </h2>
          <PaymentForm
            onPaymentSettled={() => setListRefreshKey((k) => k + 1)}
          />
        </section>

        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-800">
              Payment history
            </h2>
            <button
              type="button"
              onClick={() => setListRefreshKey((k) => k + 1)}
              className="text-sm font-medium text-green-700 hover:text-green-800"
            >
              Refresh
            </button>
          </div>
          <PaymentsList refreshKey={listRefreshKey} />
        </section>
      </main>
    </div>
  );
}

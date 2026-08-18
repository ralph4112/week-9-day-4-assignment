# Week 9, Day 4 — Payment Form UI

React payment form with Kenyan phone formatting, STK Push, live status polling, payments history, and an M-Pesa-style receipt card.

Builds on the Day 3 Express + Prisma M-Pesa backend.

## Screenshot

[![PayLink M-Pesa payment form](./screenshot/mpesa-payment-form.png)](./screenshot/mpesa-payment-form.png)

The payment form collects a Kenyan phone number and amount, then starts an STK Push. The screenshot also shows the payment history section below the form.

## Features

- **Payment form** — `type="tel"` phone input with `07XX XXX XXXX` formatting, KES amount prefix, validation (1–150,000 KES), and Enter-to-submit
- **Status flow** — spinner “Waiting for payment…”, polls `GET /api/payments/:id/poll` every 3s (max 40), then success or failure screens
- **Payments list** — masked phones, formatted amounts, color-coded status badges, newest first
- **Bonus receipt** — green M-Pesa-style card with Share Receipt (clipboard)

## Project structure

```text
week-9-day-4-assignment/
├── client/                 # Vite + React + Tailwind UI (port 5173)
│   ├── src/
│   │   ├── components/
│   │   │   ├── PaymentForm.jsx
│   │   │   ├── PaymentsList.jsx
│   │   │   └── MpesaReceipt.jsx
│   │   ├── utils/
│   │   │   ├── phone.js
│   │   │   └── format.js
│   │   ├── App.jsx
│   │   └── index.css
│   └── vite.config.js      # Proxies /api → localhost:3000
├── screenshot/
│   └── mpesa-payment-form.png
├── server.js               # Express API
├── mpesa.js
├── phone.js
├── prisma/
├── .env.example
└── README.md
```

## Setup

### 1. Backend

```bash
cd week-9-day-4-assignment
npm install
cp .env.example .env
npx prisma migrate deploy
npx prisma generate
```

Edit `.env`:

- For **local UI testing** (no Daraja): keep `MOCK_STK=true`
- For **real sandbox STK**: set `MOCK_STK=false` and fill in your Daraja credentials + ngrok callback URL

```bash
npm run dev
# Server: http://localhost:3000
```

### 2. Frontend

```bash
cd client
npm install
npm run dev
# App: http://localhost:5173
```

Vite proxies `/api/*` to the Express server.

## API used by the UI

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/payments` | Start STK Push / create pending payment |
| `GET` | `/api/payments/:id/poll` | Poll payment status (every 3s from the client) |
| `GET` | `/api/payments` | List payments for the history table |
| `POST` | `/api/mpesa/callback` | Daraja webhook |
| `POST` | `/api/mpesa/simulate-callback` | Local success/cancel simulation |

## Local demo (MOCK_STK)

1. Start server + client with `MOCK_STK=true`
2. Submit the form with a valid phone (e.g. `0712 345 678`) and amount
3. On the waiting screen, click **Simulate success** or **Simulate cancel**
4. Polling picks up the new status within ~3 seconds

## Live sandbox

1. Set `MOCK_STK=false` and real Daraja env vars
2. Expose the callback with ngrok and set `MPESA_CALLBACK_URL`
3. Submit the form — STK prompt appears on the registered sandbox phone
4. Enter PIN; callback (or poll query) resolves to success/failure

## Grading checklist

| Task | Points |
| --- | --- |
| Payment form (phone format, KES prefix, validation) | 25 |
| Status flow (poll, success, failure, cleanup) | 25 |
| Payments list (mask, format, badges) | 20 |
| Clean reusable components + poll cleanup | 10 |
| Bonus M-Pesa receipt + share | 10 |

## Notes

- AI-assisted sections have short comments above them explaining what the code does.
- Never commit `.env` or real consumer secrets.

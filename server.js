/**
 * Express API for M-Pesa STK Push, payment polling for the React UI,
 * callbacks, and a local callback simulator.
 */
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const axios = require("axios");
const { PrismaClient } = require("@prisma/client");
const {
  validateConfig,
  initiateSTKPush,
  querySTKStatus,
  checkDarajaHealth,
} = require("./mpesa");
const { formatPhoneNumber } = require("./phone");

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

/**
 * Looks up a named entry inside CallbackMetadata.Item and returns its Value.
 * AI-assisted: walks the metadata array Safaricom sends so we can pull Amount,
 * receipt, phone, and date without hard-coding indexes.
 */
function getCallbackValue(metadata, name) {
  if (!metadata || !Array.isArray(metadata.Item)) {
    return null;
  }
  const item = metadata.Item.find((entry) => entry.Name === name);
  return item ? item.Value : null;
}

/**
 * Maps a Daraja ResultCode to our local payment status string.
 */
function statusFromResultCode(resultCode) {
  const code = Number(resultCode);
  if (code === 0) return "completed";
  if (code === 1032) return "cancelled";
  return "failed";
}

/**
 * Shared shape returned by poll / list endpoints for the React client.
 */
function paymentPayload(payment) {
  return {
    id: payment.id,
    checkoutRequestId: payment.checkoutRequestId,
    phoneNumber: payment.phoneNumber,
    amount: payment.amount,
    accountReference: payment.accountReference,
    status: payment.status,
    resultCode: payment.resultCode,
    resultDesc: payment.resultDesc,
    mpesaReceiptNumber: payment.mpesaReceiptNumber,
    transactionDate: payment.transactionDate,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

app.get("/", (req, res) => {
  res.json({
    message: "Week 9 Day 4 — Payment Form UI API",
    endpoints: [
      "GET /api/health",
      "POST /api/payments",
      "GET /api/payments",
      "GET /api/payments/:id/poll",
      "POST /api/mpesa/stkpush",
      "POST /api/mpesa/callback",
      "POST /api/mpesa/query",
      "POST /api/mpesa/simulate-callback",
      "GET /api/mpesa/health",
    ],
  });
});

app.get("/api/health", (req, res) => {
  try {
    const config = validateConfig();
    res.json({
      status: "ok",
      mpesa_configured: true,
      environment: config.env,
      shortcode: config.shortcode,
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      mpesa_configured: false,
      message: error.message,
    });
  }
});

/**
 * Creates a pending payment and triggers STK Push.
 * Used by both the Day 4 UI (POST /api/payments) and Day 2/3 path.
 */
async function handleStkPush(req, res) {
  const { phoneNumber, amount, accountReference, transactionDesc } =
    req.body || {};

  const phoneResult = formatPhoneNumber(phoneNumber);
  if (!phoneResult.success) {
    return res.status(400).json({
      success: false,
      error: phoneResult.error,
    });
  }

  if (amount === undefined || amount === null || amount === "") {
    return res.status(400).json({ success: false, error: "Amount is required." });
  }

  const numericAmount = Number(amount);
  if (
    !Number.isInteger(numericAmount) ||
    numericAmount < 1 ||
    numericAmount > 150000
  ) {
    return res.status(400).json({
      success: false,
      error: "Amount must be between 1 and 150,000 KES",
    });
  }

  try {
    // MOCK_STK=true skips Daraja so the React UI can be tested locally
    const useMock = String(process.env.MOCK_STK || "").toLowerCase() === "true";

    let checkoutRequestId;
    let merchantRequestId = null;

    if (useMock) {
      checkoutRequestId = `ws_MOCK_${Date.now()}`;
      merchantRequestId = `mock-merchant-${Date.now()}`;
      console.log(
        `MOCK_STK: created pending payment ${checkoutRequestId} (no Daraja call)`
      );
    } else {
      const daraja = await initiateSTKPush(
        phoneResult.formatted,
        numericAmount,
        accountReference || "PayLink",
        transactionDesc || "Payment"
      );
      checkoutRequestId = daraja.CheckoutRequestID;
      merchantRequestId = daraja.MerchantRequestID || null;
    }

    const payment = await prisma.payment.create({
      data: {
        checkoutRequestId,
        merchantRequestId,
        phoneNumber: phoneResult.formatted,
        amount: numericAmount,
        accountReference: accountReference || "PayLink",
        transactionDesc: transactionDesc || "Payment",
        status: "pending",
      },
    });

    return res.status(200).json({
      success: true,
      message: "STK Push sent. Check your phone for the M-Pesa prompt.",
      data: {
        paymentId: payment.id,
        id: payment.id,
        checkoutRequestId: payment.checkoutRequestId,
        phoneNumber: payment.phoneNumber,
        amount: payment.amount,
        status: payment.status,
        mock: useMock,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

app.post("/api/payments", handleStkPush);
app.post("/api/mpesa/stkpush", handleStkPush);

/**
 * Lists all payments newest-first for the PaymentsList UI.
 */
app.get("/api/payments", async (req, res) => {
  try {
    const payments = await prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
    });
    res.json({
      success: true,
      count: payments.length,
      payments: payments.map(paymentPayload),
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Poll endpoint for the React payment status flow.
 * Returns DB status; if still pending, asks Daraja STK Query once.
 */
app.get("/api/payments/:id/poll", async (req, res) => {
  const { id } = req.params;

  try {
    let payment = await prisma.payment.findUnique({ where: { id } });

    if (!payment) {
      return res.status(404).json({
        success: false,
        error: "Payment not found",
      });
    }

    // Already settled — return current row for the UI
    if (["completed", "failed", "cancelled"].includes(payment.status)) {
      return res.status(200).json({
        success: true,
        data: paymentPayload(payment),
      });
    }

    // Still pending — try Daraja query (skip when MOCK_STK; use simulate-callback instead)
    const useMock = String(process.env.MOCK_STK || "").toLowerCase() === "true";
    if (!useMock) {
      try {
        const queryResult = await querySTKStatus(payment.checkoutRequestId);
        const responseCode = String(queryResult.ResponseCode ?? "");

        if (responseCode === "0") {
          const resultCode = parseInt(queryResult.ResultCode, 10);
          const resultDesc =
            queryResult.ResultDesc || queryResult.ResponseDescription || null;
          const status = statusFromResultCode(resultCode);

          payment = await prisma.payment.update({
            where: { id },
            data: {
              status,
              resultCode: Number.isNaN(resultCode) ? null : resultCode,
              resultDesc,
            },
          });
        }
      } catch (darajaError) {
        console.warn(`Poll STK query failed: ${darajaError.message}`);
      }
    }

    return res.status(200).json({
      success: true,
      data: paymentPayload(payment),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/mpesa/callback — Safaricom STK result webhook.
 */
app.post("/api/mpesa/callback", async (req, res) => {
  res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });

  try {
    const stkCallback = req.body?.Body?.stkCallback;
    if (!stkCallback) {
      console.warn("Callback missing Body.stkCallback");
      return;
    }

    const {
      ResultCode,
      ResultDesc,
      MerchantRequestID,
      CheckoutRequestID,
      CallbackMetadata,
    } = stkCallback;

    if (!CheckoutRequestID) {
      console.warn("Callback missing CheckoutRequestID");
      return;
    }

    const existing = await prisma.payment.findUnique({
      where: { checkoutRequestId: CheckoutRequestID },
    });

    if (!existing) {
      console.warn(
        `Callback for unknown CheckoutRequestID: ${CheckoutRequestID}`
      );
      return;
    }

    if (existing.status !== "pending") {
      console.log(
        `Duplicate callback for ${CheckoutRequestID}. Already ${existing.status}. Skipping.`
      );
      return;
    }

    const resultCode = Number(ResultCode);

    if (resultCode === 0) {
      const amount = getCallbackValue(CallbackMetadata, "Amount");
      const mpesaReceiptNumber = getCallbackValue(
        CallbackMetadata,
        "MpesaReceiptNumber"
      );
      const transactionDate = getCallbackValue(
        CallbackMetadata,
        "TransactionDate"
      );
      const phoneFromMeta = getCallbackValue(CallbackMetadata, "PhoneNumber");

      await prisma.payment.update({
        where: { checkoutRequestId: CheckoutRequestID },
        data: {
          status: "completed",
          resultCode,
          resultDesc: ResultDesc || null,
          merchantRequestId: MerchantRequestID || existing.merchantRequestId,
          amount: amount != null ? Number(amount) : existing.amount,
          mpesaReceiptNumber:
            mpesaReceiptNumber != null ? String(mpesaReceiptNumber) : null,
          transactionDate:
            transactionDate != null ? String(transactionDate) : null,
          phoneNumber:
            phoneFromMeta != null
              ? String(phoneFromMeta)
              : existing.phoneNumber,
        },
      });

      console.log(
        `Payment ${CheckoutRequestID} completed. Receipt: ${mpesaReceiptNumber}`
      );
    } else {
      const status = statusFromResultCode(resultCode);

      await prisma.payment.update({
        where: { checkoutRequestId: CheckoutRequestID },
        data: {
          status,
          resultCode,
          resultDesc: ResultDesc || null,
          merchantRequestId: MerchantRequestID || existing.merchantRequestId,
        },
      });

      console.log(
        `Payment ${CheckoutRequestID} ${status}: ${ResultDesc || "No description"}`
      );
    }
  } catch (error) {
    console.error("Error processing M-Pesa callback:", error.message);
  }
});

app.post("/api/mpesa/query", async (req, res) => {
  const { checkoutRequestId } = req.body || {};

  if (!checkoutRequestId || String(checkoutRequestId).trim() === "") {
    return res.status(400).json({
      success: false,
      error: "checkoutRequestId is required",
    });
  }

  try {
    const payment = await prisma.payment.findUnique({
      where: { checkoutRequestId },
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        error: "Payment not found",
      });
    }

    if (["completed", "failed", "cancelled"].includes(payment.status)) {
      return res.status(200).json({
        success: true,
        data: paymentPayload(payment),
      });
    }

    try {
      const queryResult = await querySTKStatus(checkoutRequestId);
      const responseCode = String(queryResult.ResponseCode ?? "");
      if (responseCode !== "0") {
        return res.status(200).json({
          success: true,
          data: {
            ...paymentPayload(payment),
            message:
              "Payment is still being processed. Try again in a few seconds.",
          },
        });
      }

      const resultCode = parseInt(queryResult.ResultCode, 10);
      const resultDesc =
        queryResult.ResultDesc || queryResult.ResponseDescription || null;
      const status = statusFromResultCode(resultCode);

      const updated = await prisma.payment.update({
        where: { checkoutRequestId },
        data: {
          status,
          resultCode: Number.isNaN(resultCode) ? null : resultCode,
          resultDesc,
        },
      });

      return res.status(200).json({
        success: true,
        data: paymentPayload(updated),
      });
    } catch (darajaError) {
      console.warn(`STK query failed: ${darajaError.message}`);
      return res.status(200).json({
        success: true,
        data: {
          ...paymentPayload(payment),
          message:
            "Payment is still being processed. Try again in a few seconds.",
        },
      });
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * Bonus: simulate success/cancel callback for local UI testing without Daraja.
 */
app.post("/api/mpesa/simulate-callback", async (req, res) => {
  const { checkoutRequestId, success, paymentId } = req.body || {};

  let payment = null;
  if (paymentId) {
    payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  } else if (checkoutRequestId) {
    payment = await prisma.payment.findUnique({
      where: { checkoutRequestId },
    });
  }

  if (!payment) {
    return res.status(404).json({
      success: false,
      error: "Payment not found. Provide paymentId or checkoutRequestId.",
    });
  }

  if (typeof success !== "boolean") {
    return res.status(400).json({
      success: false,
      error: "success must be a boolean",
    });
  }

  const randomPart = Math.random().toString(36).substring(2, 9).toUpperCase();
  const receipt = `SIM${randomPart}`;
  const id = payment.checkoutRequestId;

  let payload;
  if (success) {
    payload = {
      Body: {
        stkCallback: {
          MerchantRequestID: payment.merchantRequestId || "sim-merchant-001",
          CheckoutRequestID: id,
          ResultCode: 0,
          ResultDesc: "The service request is processed successfully.",
          CallbackMetadata: {
            Item: [
              { Name: "Amount", Value: payment.amount },
              { Name: "MpesaReceiptNumber", Value: receipt },
              {
                Name: "TransactionDate",
                Value: Number(
                  new Date()
                    .toISOString()
                    .replace(/\D/g, "")
                    .slice(0, 14)
                ),
              },
              {
                Name: "PhoneNumber",
                Value: Number(payment.phoneNumber) || payment.phoneNumber,
              },
            ],
          },
        },
      },
    };
  } else {
    payload = {
      Body: {
        stkCallback: {
          MerchantRequestID: payment.merchantRequestId || "sim-merchant-001",
          CheckoutRequestID: id,
          ResultCode: 1032,
          ResultDesc: "Request cancelled by user.",
        },
      },
    };
  }

  try {
    const callbackUrl = `http://127.0.0.1:${PORT}/api/mpesa/callback`;
    const callbackResponse = await axios.post(callbackUrl, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 10000,
    });

    await new Promise((resolve) => setTimeout(resolve, 150));

    const updated = await prisma.payment.findUnique({
      where: { checkoutRequestId: id },
    });

    return res.status(200).json({
      success: true,
      message: success
        ? "Simulated successful callback sent"
        : "Simulated cancelled callback sent",
      callbackAck: callbackResponse.data,
      data: updated,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

app.get("/api/mpesa/payments", async (req, res) => {
  try {
    const payments = await prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
    });
    res.json({ success: true, count: payments.length, payments });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get("/api/mpesa/health", async (req, res) => {
  const result = await checkDarajaHealth();
  const statusCode = result.reachable ? 200 : 503;
  res.status(statusCode).json(result);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);

    try {
      validateConfig();
      console.log(
        `M-Pesa env: ${process.env.MPESA_ENV} | shortcode: ${process.env.MPESA_SHORTCODE}`
      );
    } catch (error) {
      console.warn(`Config warning: ${error.message}`);
    }
  });
}

module.exports = { app, prisma, getCallbackValue };

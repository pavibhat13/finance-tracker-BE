import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseStatementFile, parseCreditCardPdfText } from "../src/services/statementParsers/index.js";
import { parseHdfcCardRows } from "../src/services/statementParsers/hdfcCardParser.js";

const originalSampleDir = path.resolve(process.cwd(), "../sample-statements");
const sampleDir = fs.existsSync(originalSampleDir)
  ? originalSampleDir
  : path.resolve(process.cwd(), "../client/sample-statements");

test("Parse HDFC Bank Statement CSV", async () => {
  const file = path.join(sampleDir, "hdfc_bank_statement.csv");
  const result = await parseStatementFile(file, "HDFC_BANK");

  assert.equal(result.format, "HDFC_BANK");
  assert.equal(result.rows.length, 10);

  // Check first row (Salary Credit)
  const salary = result.rows[0];
  assert.equal(salary.type, "INCOME");
  assert.equal(salary.amount, 120000);
  assert.equal(salary.referenceId, "SAL20261101");

  // Check second row (Swiggy Debit)
  const swiggy = result.rows[1];
  assert.equal(swiggy.type, "EXPENSE");
  assert.equal(swiggy.amount, 450);
  assert.equal(swiggy.cleanDescription, "SWIGGY");
  assert.equal(swiggy.referenceId, "UPI11029384");
});

test("Parse SBI Bank Statement CSV", async () => {
  const file = path.join(sampleDir, "sbi_bank_statement.csv");
  const result = await parseStatementFile(file, "SBI_BANK");

  assert.equal(result.format, "SBI_BANK");
  assert.equal(result.rows.length, 7);

  // Check first row (Transfer Inward)
  const trf = result.rows[0];
  assert.equal(trf.type, "INCOME");
  assert.equal(trf.amount, 25000);

  // Check second row (Electricity bill)
  const bill = result.rows[1];
  assert.equal(bill.type, "EXPENSE");
  assert.equal(bill.amount, 1850);
});

test("Parse HDFC Credit Card Statement CSV with Dr/Cr and Refunds", async () => {
  const file = path.join(sampleDir, "hdfc_credit_card_statement.csv");
  const result = await parseStatementFile(file, "HDFC_CREDIT_CARD");

  assert.equal(result.format, "HDFC_CREDIT_CARD");
  assert.equal(result.rows.length, 6);

  // Check Netflix expense (Dr)
  const netflix = result.rows[0];
  assert.equal(netflix.type, "EXPENSE");
  assert.equal(netflix.amount, 649);

  // Check Swiggy refund (Cr)
  const refund = result.rows[4];
  assert.equal(refund.type, "INCOME");
  assert.equal(refund.amount, 450);
});

test("Extract credit-card PDF rows from the supported domestic transaction layouts", () => {
  const rows = parseCreditCardPdfText(`
    Domestic Transactions
    30/10/2026 09:54 UPI-Flipkart Payments ₹ 747.00
    01/11/2026 08:16 UPI-IRCTC Rail APP ₹ 662.22
    16/11/2026 23:18 CREDIT CARD PAYMENT Net Banking + ₹ 277.16
  `);

  assert.equal(rows.length, 3);
  assert.equal(rows[0]["Transaction Description"], "UPI-Flipkart Payments");
  assert.equal(rows[0].Amount, 747);
  assert.equal(rows[2]["Dr/Cr"], "Cr");

  const ocrStyleRows = parseCreditCardPdfText("24/10/2026 10:58 UPI-PORTER PG 54.00");
  assert.equal(ocrStyleRows[0].Amount, 54);
});

test("Credit-card payments are settlements, while refunds remain normal credits", () => {
  const [payment, refund] = parseHdfcCardRows([
    {
      "Date & Time": "16/11/2026 23:18",
      // HDFC's export sometimes joins PAYMENT and Net with no space.
      "Transaction Description": "CREDIT CARD PAYMENTNet Banking",
      Amount: "+ ₹ 277.16",
      "Dr/Cr": "Cr"
    },
    {
      "Date & Time": "17/11/2026 10:00",
      "Transaction Description": "Merchant refund",
      Amount: "+ ₹ 54.00",
      "Dr/Cr": "Cr"
    }
  ]);

  assert.equal(payment.type, "INCOME");
  assert.equal(payment.isCardSettlement, true);
  assert.equal(refund.isCardSettlement, false);
});

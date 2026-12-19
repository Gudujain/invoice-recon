const { createHash } = require("node:crypto");
const { parse } = require("csv-parse/sync");
const { z } = require("zod");
const { TRANSACTION_TYPES } = require("../models/constants");
const { WorkspaceRequestError } = require("./workspaceApi");

const MAX_CSV_BYTES = 512 * 1024;
const MAX_ROWS = 1000;
const required = ["date", "description", "amount", "type"];
const optional = ["reference", "counterparty"];
const fallbackPrefix = "CSV-SHA256:";
const isoDay = z.iso.date();
const normalize = (value) => value.trim().replace(/\r\n?/g, "\n").normalize("NFC");

function amountInPaise(value) {
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return amount > 0n && amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null;
}

function transactionSignature({ transactionDate, description, amountPaise, type, counterparty }) {
  return JSON.stringify([transactionDate.toISOString(), description, amountPaise, type, counterparty || ""]);
}

function validateRow(record, header, line) {
  if (record.length !== header.length) return { line, state: "invalid", errors: ["Wrong number of columns."] };
  const fields = Object.fromEntries(header.map((key, index) => [key, normalize(record[index])]));
  const { date, description, amount } = fields;
  const reference = fields.reference || "";
  const counterparty = fields.counterparty || "";
  const type = fields.type.toLowerCase();
  const amountPaise = amountInPaise(amount);
  const errors = [];

  if (!isoDay.safeParse(date).success) errors.push("Date must be a valid YYYY-MM-DD calendar date.");
  if (!description || description.length > 500) errors.push("Description must have 1–500 characters.");
  if (amountPaise === null) errors.push("Amount must be positive rupees with up to two decimal places and fit in safe paise.");
  if (!TRANSACTION_TYPES.includes(type)) errors.push("Type must be credit or debit.");
  if (reference.length > 100 || /[\r\n\t]/.test(reference) || reference.toUpperCase().startsWith(fallbackPrefix)) {
    errors.push("Reference is invalid or uses a reserved prefix.");
  }
  if (counterparty.length > 200) errors.push("Counterparty may have up to 200 characters.");
  if (errors.length) return { line, state: "invalid", errors };

  const transaction = { transactionDate: new Date(date), description, amountPaise, type,
    ...(counterparty && { counterparty }) };
  const digest = createHash("sha256").update(transactionSignature(transaction)).digest("hex");
  return {
    line, state: "ready",
    transaction: { ...transaction, bankReference: reference || fallbackPrefix + digest }
  };
}

function parseBankCsv(buffer, maxRows = MAX_ROWS) {
  if (!Buffer.isBuffer(buffer)) throw new WorkspaceRequestError(415, "Send a text/csv file.");
  if (buffer.length > MAX_CSV_BYTES) throw new WorkspaceRequestError(413, "CSV files may be up to 512 KiB.");
  let records;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    if (text.includes("\0")) throw new Error("Invalid CSV text");
    let nonblank = 0;
    records = parse(text, {
      bom: true, trim: true, info: true, skip_empty_lines: true,
      relax_column_count: true, max_record_size: 4096,
      on_record(entry) {
        if (!entry.record.some((field) => field.trim())) return null;
        if (++nonblank > maxRows + 1) throw new WorkspaceRequestError(400, `CSV may contain up to ${maxRows} transactions.`);
        return entry;
      }
    });
  } catch (error) {
    if (error instanceof WorkspaceRequestError) throw error;
    throw new WorkspaceRequestError(400, "CSV must be valid UTF-8 with well-formed quotes and bounded rows.");
  }

  const [first, ...rows] = records;
  if (!first || !rows.length) throw new WorkspaceRequestError(400, "CSV must contain a header and at least one transaction.");
  const header = first.record.map((value) => value.trim().toLowerCase());
  if (new Set(header).size !== header.length || required.some((key) => !header.includes(key)) ||
      header.some((key) => !required.includes(key) && !optional.includes(key))) {
    throw new WorkspaceRequestError(400, "Use date, description, amount and type columns, with optional reference and counterparty.");
  }
  return rows.map(({ record, info }) => validateRow(record, header, info.lines));
}

module.exports = { MAX_CSV_BYTES, parseBankCsv, transactionSignature };

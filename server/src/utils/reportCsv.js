function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

function rupees(paise) {
  const value = BigInt(paise);
  const absolute = value < 0n ? -value : value;
  return (value < 0n ? "-" : "") + absolute / 100n + "." + String(absolute % 100n).padStart(2, "0");
}

const date = (value) => value?.toISOString();
const moneyColumn = (key) => (row) => rupees(row[key]);

const columns = {
  invoices: [
    ["Invoice", "invoiceNumber"], ["Customer", "customerName"], ["Issue date UTC", (row) => date(row.issueDate)],
    ["Due date UTC", (row) => date(row.dueDate)], ["Status", "status"], ["Total INR", moneyColumn("totalPaise")],
    ["Paid INR", moneyColumn("paidPaise")], ["Outstanding INR", moneyColumn("outstandingPaise")]
  ],
  customers: [
    ["Customer ID", "_id"], ["Customer", "customerName"], ["Issued INR", moneyColumn("issuedPaise")],
    ["Paid INR", moneyColumn("paidPaise")], ["Outstanding INR", moneyColumn("outstandingPaise")],
    ["Outstanding invoices", "outstandingCount"]
  ],
  transactions: [
    ["Transaction ID", "_id"], ["Transaction date UTC", (row) => date(row.transactionDate)],
    ["Direction", "type"], ["Status", "status"], ["Imported", "imported"], ["Amount INR", moneyColumn("amountPaise")],
    ["Allocated INR", moneyColumn("allocatedPaise")], ["Available INR", moneyColumn("availablePaise")]
  ],
  allocations: [
    ["Allocation ID", "_id"], ["Invoice", "invoiceNumber"], ["Invoice ID", "invoiceId"], ["Transaction ID", "transactionId"],
    ["Amount INR", moneyColumn("amountPaise")], ["Allocated at UTC", (row) => date(row.createdAt)],
    ["Status", "status"], ["Reversed at UTC", (row) => date(row.reversedAt)]
  ]
};

function reportCsv(type, rows) {
  const fields = columns[type];
  const header = fields.map(([label]) => label).join(",");
  const data = rows.map((row) => fields.map(([, field]) =>
    csvCell(typeof field === "function" ? field(row) : row[field])).join(","));
  return [header, ...data].join("\r\n") + "\r\n";
}

module.exports = { reportCsv, csvCell, rupees };

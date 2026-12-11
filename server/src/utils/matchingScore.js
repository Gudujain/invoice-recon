const RULES = Object.freeze({ reference: 40, exact: 30, near: 24, partial: 15, name: 20,
  date: 10, tolerancePaise: 100, high: 70, medium: 45, ambiguity: 5, graceDays: 30 });

const words = (value = "") => String(value || "").toLowerCase().normalize("NFKD")
  .replace(/\p{M}/gu, "").match(/[a-z0-9]+/g) || [];
const aliases = { pvt: "private", ltd: "limited", corp: "corporation" };
const nameWords = (value) => words(value).map((word) => aliases[word] || word)
  .filter((word) => !["private", "limited", "corporation", "llp", "inc"].includes(word));

function containsReference(number, text) {
  const segments = String(number).match(/[a-z]+|[0-9]+/gi);
  if (!segments?.length) return false;
  const pattern = segments.join("[\\s-]*");
  return new RegExp("(^|[^a-z0-9])" + pattern + "(?![a-z0-9]|-[a-z0-9])", "i").test(text);
}

function rankCandidates(transaction, invoices, available, rules = RULES) {
  const text = [transaction.bankReference, transaction.description].filter(Boolean).join(" ");
  const payer = new Set(nameWords([transaction.counterparty, transaction.description].filter(Boolean).join(" ")));
  const results = [];
  for (const invoice of invoices) {
    const reference = containsReference(invoice.invoiceNumber, text);
    const customer = [...new Set(nameWords(invoice.customerName))];
    const name = customer.length > 0 && customer.every((word) => payer.has(word));
    const balance = invoice.totalPaise - invoice.paidPaise;
    if (available <= 0 || balance <= 0) continue;
    const difference = Math.abs(available - balance);
    if (!reference && !name && difference > rules.tolerancePaise) continue;
    const reasons = [];
    let score = 0;
    const add = (points, reason) => { score += points; reasons.push(reason); };
    if (reference) add(rules.reference, "Invoice reference found");
    if (difference === 0) add(rules.exact, "Outstanding amount matches available funds");
    else if (difference <= rules.tolerancePaise) add(rules.near, "Amount is within the matching tolerance");
    else if (available < balance) add(rules.partial, "Available funds could cover a partial payment");
    if (name) add(rules.name, "Customer name matches payer or narration");
    const date = new Date(transaction.transactionDate).getTime();
    if (date >= new Date(invoice.issueDate).getTime() &&
        date <= new Date(invoice.dueDate).getTime() + rules.graceDays * 86400000) {
      add(rules.date, "Transaction date falls within the invoice payment window");
    }
    results.push({ invoiceId: String(invoice._id), score: Math.min(100, score), reasons });
  }
  results.sort((a, b) => b.score - a.score || a.invoiceId.localeCompare(b.invoiceId));
  const ambiguous = results.length > 1 && results[0].score - results[1].score <= rules.ambiguity;
  return results.map((row) => ({ ...row, ambiguous: ambiguous && results[0].score - row.score <= rules.ambiguity }));
}

function confidence(score, ambiguous) {
  return score >= RULES.high && !ambiguous ? "high" : score >= RULES.medium ? "medium" : "low";
}
module.exports = { RULES, rankCandidates, confidence };

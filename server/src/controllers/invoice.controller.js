const invoices = require("../services/invoice.service");
const audit = require("../services/audit.service");
const { invoiceBody, invoiceQuery, invoiceAction } = require("../validators/invoice.validator");
const { objectId, parse, send } = require("../utils/workspaceApi");

const id = (req) => parse(objectId, req.params.id);
const invoiceDetails = ({ customerId, totalPaise, status }) => ({ customerId, amountPaise: totalPaise, status });

async function list(req, res) {
  return send(res, await invoices.listInvoices(req.tenant.id, parse(invoiceQuery, req.query)), "Invoices retrieved.");
}

async function get(req, res) {
  return send(res, { invoice: await invoices.getInvoice(req.tenant.id, id(req)) }, "Invoice retrieved.");
}

async function create(req, res) {
  const invoice = await invoices.createInvoice(req.tenant.id, req.user.id, parse(invoiceBody, req.body));
  await audit.record(audit.requestActor(req), "invoice.created", invoice.id, invoiceDetails(invoice));
  return send(res, { invoice }, "Draft invoice created.", 201);
}

async function update(req, res) {
  const invoice = await invoices.updateInvoice(req.tenant.id, id(req), parse(invoiceBody, req.body));
  await audit.record(audit.requestActor(req), "invoice.updated", invoice.id, invoiceDetails(invoice));
  return send(res, { invoice }, "Draft invoice saved.");
}

async function changeStatus(req, res) {
  const { action } = parse(invoiceAction, req.body);
  const invoice = await invoices.changeInvoiceStatus(req.tenant.id, id(req), action);
  await audit.record(audit.requestActor(req), action === "issue" ? "invoice.issued" : "invoice.cancelled",
    invoice.id, invoiceDetails(invoice));
  return send(res, { invoice }, "Invoice status updated.");
}

async function remove(req, res) {
  const invoiceId = id(req);
  await invoices.deleteInvoice(req.tenant.id, invoiceId);
  await audit.record(audit.requestActor(req), "invoice.deleted", invoiceId);
  return send(res, { id: invoiceId }, "Draft invoice deleted.");
}

module.exports = { list, get, create, update, changeStatus, remove };

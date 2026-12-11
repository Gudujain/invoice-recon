const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Invoice = require("../models/Invoice");
const calculateInvoiceTotals = require("../utils/invoiceTotals");
const nextInvoiceNumber = require("../utils/invoiceNumber");
const { WorkspaceRequestError, literalRegex, listPage } = require("../utils/workspaceApi");

function isOverdue({ status, dueDate }, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return Invoice.payableStatuses().includes(status) && dueDate.toISOString().slice(0, 10) < today;
}

function publicInvoice(invoice, customer) {
  const { _id, invoiceNumber, issueDate, dueDate, subtotalPaise, taxPaise, totalPaise,
    paidPaise, status, notes, createdAt, updatedAt } = invoice;
  return {
    id: String(_id), invoiceNumber, customerId: String(invoice.customerId),
    customer: customer ? {
      id: String(customer._id), name: customer.name, email: customer.email, phone: customer.phone,
      gstin: customer.gstin, address: customer.address, city: customer.city, state: customer.state, pincode: customer.pincode
    } : null,
    issueDate, dueDate,
    items: (invoice.items ?? []).map(({ description, quantity, unitPricePaise, taxBps }) =>
      ({ description, quantity, unitPricePaise, taxBps })),
    subtotalPaise, taxPaise, totalPaise, paidPaise,
    outstandingPaise: status === "cancelled" ? 0 : totalPaise - paidPaise,
    status, overdue: isOverdue(invoice), notes, createdAt, updatedAt
  };
}

async function readCustomer(tenantId, id) {
  return Customer.findOne({ tenantId, _id: id })
    .select("name email phone gstin address city state pincode status").lean();
}

async function activeCustomer(tenantId, id) {
  const customer = await readCustomer(tenantId, id);
  if (!customer) throw new WorkspaceRequestError(404, "Customer not found.");
  if (customer.status !== "active") throw new WorkspaceRequestError(409, "Select an active customer.");
  return customer;
}

function calculatedFields(input) {
  try {
    return { ...input, ...calculateInvoiceTotals(input.items) };
  } catch (error) {
    if (error instanceof RangeError) throw new WorkspaceRequestError(400, error.message);
    throw error;
  }
}

async function createInvoice(tenantId, userId, input) {
  const fields = calculatedFields(input);
  const customer = await activeCustomer(tenantId, input.customerId);
  const invoiceNumber = await nextInvoiceNumber(tenantId, Number(input.issueDate.slice(0, 4)));
  try {
    const invoice = await Invoice.create({
      ...fields, tenantId, invoiceNumber, createdByUserId: userId, status: "draft"
    });
    return publicInvoice(invoice, customer);
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.invoiceNumber) {
      throw new WorkspaceRequestError(409, "Invoice number already exists. Please try again.");
    }
    throw error;
  }
}

async function listInvoices(tenantId, query) {
  const filter = { tenantId };
  if (query.search) filter.invoiceNumber = literalRegex(query.search);
  if (query.customerId) filter.customerId = query.customerId;
  if (query.status) filter.status = query.status;
  if (query.eligibleForAllocation) {
    filter.status = { $in: Invoice.payableStatuses(), ...(query.status && { $eq: query.status }) };
    filter.$expr = { $gt: ["$totalPaise", "$paidPaise"] };
  }
  if (query.from || query.to) {
    filter.issueDate = {
      ...(query.from && { $gte: new Date(query.from) }),
      ...(query.to && { $lte: new Date(query.to) })
    };
  }
  const { rows, pagination } = await listPage(Invoice, filter, query, { issueDate: -1, _id: -1 });
  const customerIds = rows.map(({ customerId }) => customerId);
  const customers = customerIds.length
    ? await Customer.find({ tenantId, _id: { $in: customerIds } }).select("name").lean()
    : [];
  const byId = new Map(customers.map((customer) => [String(customer._id), customer]));
  return { invoices: rows.map((row) => publicInvoice(row, byId.get(String(row.customerId)))), pagination };
}

function requireInvoice(invoice) {
  if (!invoice) throw new WorkspaceRequestError(404, "Invoice not found.");
  return invoice;
}

async function getInvoice(tenantId, id) {
  const invoice = requireInvoice(await Invoice.findOne({ tenantId, _id: id }).lean());
  return publicInvoice(invoice, await readCustomer(tenantId, invoice.customerId));
}

async function updateInvoice(tenantId, id, input) {
  const invoice = requireInvoice(await Invoice.findOne({ tenantId, _id: id }));
  if (invoice.status !== "draft") throw new WorkspaceRequestError(409, "Only drafts can be edited.");
  const customer = String(invoice.customerId) === input.customerId
    ? await readCustomer(tenantId, invoice.customerId)
    : await activeCustomer(tenantId, input.customerId);
  invoice.set({ ...calculatedFields(input), notes: input.notes });
  // Include tenant and state in the save predicate even if another request issues the draft.
  invoice.$where = { tenantId: invoice.tenantId, status: "draft", paidPaise: 0 };
  try {
    await invoice.save();
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError || error instanceof mongoose.Error.DocumentNotFoundError) {
      throw new WorkspaceRequestError(409, "Invoice changed. Reload it and try again.");
    }
    throw error;
  }
  return publicInvoice(invoice, customer);
}

const transitions = {
  issue: { from: ["draft"], to: "unpaid" },
  cancel: { from: ["draft", "unpaid"], to: "cancelled" }
};

async function changeInvoiceStatus(tenantId, id, action) {
  const { from, to } = transitions[action];
  const key = { tenantId, _id: id };
  const invoice = await Invoice.findOneAndUpdate(
    { ...key, status: { $in: from }, paidPaise: 0 },
    { $set: { status: to }, $inc: { __v: 1 } },
    { returnDocument: "after" }
  ).lean();
  if (!invoice) {
    requireInvoice(await Invoice.exists(key));
    throw new WorkspaceRequestError(409, "This invoice cannot make the requested status change.");
  }
  return publicInvoice(invoice, await readCustomer(tenantId, invoice.customerId));
}

async function deleteInvoice(tenantId, id) {
  const key = { tenantId, _id: id };
  const { deletedCount } = await Invoice.deleteOne({ ...key, status: "draft", paidPaise: 0 });
  if (!deletedCount) {
    requireInvoice(await Invoice.exists(key));
    throw new WorkspaceRequestError(409, "Only drafts can be deleted.");
  }
}

module.exports = { createInvoice, listInvoices, getInvoice, updateInvoice, changeInvoiceStatus, deleteInvoice, isOverdue };

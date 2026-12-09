const Customer = require("../models/Customer");
const { WorkspaceRequestError, literalRegex, listPage } = require("../utils/workspaceApi");

function publicCustomer(customer) {
  const { _id, name, email, phone, gstin, address, city, state, pincode, aliases,
    notes, status, createdAt, updatedAt } = customer;
  return { id: String(_id), name, email, phone, gstin, address, city, state, pincode,
    aliases, notes, status, isActive: status === "active", createdAt, updatedAt };
}

async function warnDuplicate(tenantId, name, excludeId) {
  const filter = { tenantId, name: literalRegex(name, true) };
  if (excludeId) filter._id = { $ne: excludeId };
  return await Customer.exists(filter) ? ["A customer with this name already exists in this workspace."] : [];
}

function customerFields({ isActive, ...fields }) {
  if (isActive !== undefined) fields.status = isActive ? "active" : "archived";
  return fields;
}

async function createCustomer(tenantId, input) {
  const warnings = await warnDuplicate(tenantId, input.name);
  const customer = await Customer.create({ ...customerFields(input), tenantId });
  return { customer: publicCustomer(customer), warnings };
}

async function listCustomers(tenantId, query) {
  const filter = { tenantId };
  if (query.status) filter.status = query.status;
  if (query.search) {
    const pattern = literalRegex(query.search);
    filter.$or = ["name", "email", "phone", "gstin", "aliases"].map((field) => ({ [field]: pattern }));
  }
  const { rows, pagination } = await listPage(Customer, filter, query, { name: 1, _id: 1 });
  return { customers: rows.map(publicCustomer), pagination };
}

function requireCustomer(customer) {
  if (!customer) throw new WorkspaceRequestError(404, "Customer not found.");
  return customer;
}

async function getCustomer(tenantId, id) {
  return publicCustomer(requireCustomer(await Customer.findOne({ tenantId, _id: id }).lean()));
}

async function updateCustomer(tenantId, id, input) {
  const warnings = await warnDuplicate(tenantId, input.name, id);
  const fields = customerFields(input);
  const $set = {};
  const $unset = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value === "") $unset[field] = 1;
    else $set[field] = value;
  }
  const customer = requireCustomer(await Customer.findOneAndUpdate(
    { tenantId, _id: id }, { $set, $unset }, { returnDocument: "after", runValidators: true }
  ).lean());
  return { customer: publicCustomer(customer), warnings };
}

async function archiveCustomer(tenantId, id) {
  const customer = requireCustomer(await Customer.findOneAndUpdate(
    { tenantId, _id: id }, { $set: { status: "archived" } }, { returnDocument: "after" }
  ).lean());
  return { customer: publicCustomer(customer) };
}

module.exports = { createCustomer, listCustomers, getCustomer, updateCustomer, archiveCustomer };

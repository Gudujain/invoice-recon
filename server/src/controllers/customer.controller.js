const customers = require("../services/customer.service");
const audit = require("../services/audit.service");
const { customerBody, customerQuery } = require("../validators/customer.validator");
const { objectId, parse, send } = require("../utils/workspaceApi");

const id = (req) => parse(objectId, req.params.id);

async function list(req, res) {
  return send(res, await customers.listCustomers(req.tenant.id, parse(customerQuery, req.query)), "Customers retrieved.");
}

async function get(req, res) {
  return send(res, { customer: await customers.getCustomer(req.tenant.id, id(req)) }, "Customer retrieved.");
}

async function create(req, res) {
  const result = await customers.createCustomer(req.tenant.id, parse(customerBody, req.body));
  await audit.record(audit.requestActor(req), "customer.created", result.customer.id, { status: result.customer.status });
  return send(res, result, "Customer created.", 201);
}

async function update(req, res) {
  const result = await customers.updateCustomer(req.tenant.id, id(req), parse(customerBody, req.body));
  await audit.record(audit.requestActor(req), "customer.updated", result.customer.id, { status: result.customer.status });
  return send(res, result, "Customer saved.");
}

async function archive(req, res) {
  const result = await customers.archiveCustomer(req.tenant.id, id(req));
  await audit.record(audit.requestActor(req), "customer.archived", result.customer.id);
  return send(res, result, "Customer deactivated.");
}

module.exports = { list, get, create, update, archive };

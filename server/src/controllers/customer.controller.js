const customers = require("../services/customer.service");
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
  return send(res, await customers.createCustomer(req.tenant.id, parse(customerBody, req.body)), "Customer created.", 201);
}

async function update(req, res) {
  return send(res, await customers.updateCustomer(req.tenant.id, id(req), parse(customerBody, req.body)), "Customer saved.");
}

async function archive(req, res) {
  return send(res, await customers.archiveCustomer(req.tenant.id, id(req)), "Customer deactivated.");
}

module.exports = { list, get, create, update, archive };

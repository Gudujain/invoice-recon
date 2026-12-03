const { Types } = require("mongoose");

function fixedId(suffix) {
  return new Types.ObjectId("5eed0000000000000000" + suffix);
}

const IDS = {
  asha: fixedId("0001"),
  ravi: fixedId("0002"),
  tenantA: fixedId("0011"),
  tenantB: fixedId("0012"),
  acme: fixedId("0021"),
  bright: fixedId("0022"),
  green: fixedId("0023"),
  inv1: fixedId("0031"),
  inv2: fixedId("0032"),
  invB: fixedId("0033"),
  txn1: fixedId("0041"),
  txn2: fixedId("0042"),
  txnB: fixedId("0043")
};

const SEED_TENANT_IDS = [IDS.tenantA, IDS.tenantB];
const SEED_EMAILS = ["asha@seed.test", "ravi@seed.test"];

module.exports = { IDS, SEED_TENANT_IDS, SEED_EMAILS };

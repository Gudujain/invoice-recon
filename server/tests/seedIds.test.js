const { Types } = require("mongoose");
const seedIdsPath = require.resolve("../src/seed/seedIds");

test("uses all 13 exact contract ObjectIds, tenant IDs and synthetic emails", () => {
  const { IDS, SEED_TENANT_IDS, SEED_EMAILS } = require(seedIdsPath);
  const suffixes = {
    asha: "0001", ravi: "0002", tenantA: "0011", tenantB: "0012",
    acme: "0021", bright: "0022", green: "0023",
    inv1: "0031", inv2: "0032", invB: "0033",
    txn1: "0041", txn2: "0042", txnB: "0043"
  };
  expect(Object.keys(IDS)).toEqual(Object.keys(suffixes));
  for (const [key, suffix] of Object.entries(suffixes)) {
    expect(IDS[key]).toBeInstanceOf(Types.ObjectId);
    expect(IDS[key].toHexString()).toMatch(/^[a-f0-9]{24}$/);
    expect(IDS[key].toHexString()).toBe("5eed0000000000000000" + suffix);
  }
  expect(new Set(Object.values(IDS).map(String)).size).toBe(13);
  expect(SEED_TENANT_IDS).toEqual([IDS.tenantA, IDS.tenantB]);
  expect(SEED_EMAILS).toEqual(["asha@seed.test", "ravi@seed.test"]);
});

test("re-evaluating the module creates the same seed IDs", () => {
  const first = require(seedIdsPath).IDS;
  delete require.cache[seedIdsPath];
  const second = require(seedIdsPath).IDS;

  expect(second).not.toBe(first);
  expect(Object.values(second).map(String)).toEqual(Object.values(first).map(String));
});

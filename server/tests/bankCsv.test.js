const { parseBankCsv } = require("../src/utils/bankCsv");
const header = "date,reference,description,counterparty,amount,type";
const parse = (rows) => parseBankCsv(Buffer.from(rows));

it("parses BOM, CRLF, commas, escaped quotes and blank rows", () => {
  const rows = parse("\uFEFF" + header + "\r\n\r\n2026-11-05,R-1,\"Tools, \"\"large\"\"\",Example,1.05,credit\r\n");
  expect(rows).toEqual([{ line: 3, state: "ready", transaction: {
    bankReference: "R-1", transactionDate: new Date("2026-11-05"),
    description: 'Tools, "large"', counterparty: "Example", amountPaise: 105, type: "credit"
  } }]);
});

it.each(["", "date,amount,type\n2026-01-01,10,credit", header + "\n", header + '\n"unclosed'])(
  "rejects an empty, malformed, or unsupported statement", (csv) => {
    expect(() => parse(csv)).toThrow();
  }
);

it.each([
  "2026-02-29,R,Example,,100,credit",
  "01/02/2026,R,Example,,100,credit",
  "2026-01-02,R,Example,,0,credit",
  "2026-01-02,R,Example,,-10,debit",
  "2026-01-02,R,Example,,99.999,credit",
  "2026-01-02,R,Example,,90071992547409.92,credit",
  "2026-01-02,R,Example,,10,payment",
  "2026-01-02,R,,,10,credit",
  "2026-01-02,R,Example,,10"
])("reports invalid field values and width at the row level", (line) => {
  expect(parse(header + "\n" + line)[0]).toMatchObject({ line: 2, state: "invalid", errors: expect.any(Array) });
});

it("uses deterministic references across normalization and distinguishes counterparties", () => {
  const rows = parse(header + "\n2026-01-02,,Sale,Buyer,1.1,CREDIT\n2026-01-02,, Sale ,Buyer,1.10,credit\n2026-01-02,,Sale,Other,1.10,credit");
  expect(rows[0].transaction.bankReference).toMatch(/^CSV-SHA256:[0-9a-f]{64}$/);
  expect(rows[0].transaction.bankReference).toBe(rows[1].transaction.bankReference);
  expect(rows[0].transaction.bankReference).not.toBe(rows[2].transaction.bankReference);
});

it("rejects overlong and invalid UTF-8 files", () => {
  expect(() => parseBankCsv(Buffer.alloc(512 * 1024 + 1))).toThrow(/512 KiB/);
  expect(() => parseBankCsv(Buffer.from([0xC3, 0x28]))).toThrow(/UTF-8/);
});

it("caps nonblank rows while allowing blank records", () => {
  const line = "2026-11-05,R1,Payment,,120,credit";
  const csv = [header, ...Array(1000).fill(line), ",,,,,"].join("\n");
  expect(parse(csv)).toHaveLength(1000);
  expect(() => parse(csv + "\n" + line)).toThrow(/1000 transactions/);
});

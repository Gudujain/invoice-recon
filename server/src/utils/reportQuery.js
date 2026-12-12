const { z } = require("zod");

const dates = { from: z.iso.date().optional(), to: z.iso.date().optional() };
const orderedDates = ({ from, to }) => !from || !to || from <= to;

function utcRange(field, { from, to }) {
  if (!from && !to) return {};
  const end = to && new Date(to + "T00:00:00.000Z");
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  return { [field]: {
    ...(from && { $gte: new Date(from + "T00:00:00.000Z") }),
    ...(end && { $lt: end })
  } };
}

module.exports = { dates, orderedDates, utcRange };

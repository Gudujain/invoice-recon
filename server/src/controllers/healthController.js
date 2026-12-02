const getHealth = (req, res) => {
  res.json({
    success: true,
    message: "Invoice Reconciliation API is running!"
  });
};

module.exports = { getHealth };

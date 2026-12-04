module.exports = {
  MEMBER_ROLES: ["owner", "admin", "accountant"],
  MEMBER_STATUSES: ["active", "invited", "suspended"],
  USER_STATUSES: ["active", "disabled"],
  TENANT_STATUSES: ["active", "suspended"],
  CUSTOMER_STATUSES: ["active", "archived"],
  INVOICE_STATUSES: ["draft", "unpaid", "partially_paid", "paid", "cancelled"],
  TRANSACTION_TYPES: ["credit", "debit"],
  TRANSACTION_STATUSES: ["unmatched", "suggested", "partially_matched", "matched", "ignored"],
  MATCH_STATUSES: ["pending", "confirmed", "rejected", "reversed"],
  MATCH_METHODS: ["auto", "manual"]
};

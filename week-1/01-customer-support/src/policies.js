/**
 * Company policy is kept apart from prompt wording and user input,
 * so support managers can update it without touching the code that calls the model.
 */
export const COMPANY_POLICIES = Object.freeze([
  "Returns are accepted within seven days of delivery.",
  "Refunds take five to seven business days after approval.",
  "Damaged products are eligible for replacement after verification.",
  "Orders may be cancelled only before shipment.",
]);

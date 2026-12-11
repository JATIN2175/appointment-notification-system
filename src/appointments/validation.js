/**
 * Input normalisation + friendly error messages.
 *
 * The actual rules (required, min/max length, mobile pattern, status enum)
 * live in schema/appointments.json and are enforced by kschema's
 * insertWithChecks / updateWithChecks. This file only cleans input before it
 * reaches kschema and translates kschema's terse messages
 * ("mobile format invalid") into something a receptionist understands.
 */

/** Trim and collapse inner whitespace: "  ravi   kumar " -> "ravi kumar". */
export const normalizeName = (value) => String(value ?? "").trim().replace(/\s+/g, " ");

/**
 * Keep digits only and drop an Indian country/trunk prefix:
 * "+91 98765-43210" -> "9876543210", "09876543210" -> "9876543210".
 */
export const normalizeMobile = (value) => {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
};

const FRIENDLY = {
  name: {
    "is required": "Patient name is required.",
    "min length": "Patient name must be at least 2 characters.",
    "max length": "Patient name must be at most 60 characters.",
    "must be string": "Patient name must be text."
  },
  mobile: {
    "is required": "Mobile number is required.",
    "format invalid": "Enter a valid 10-digit mobile number (starting with 6, 7, 8 or 9).",
    "must be string": "Mobile number must be text."
  },
  status: {
    "must be one of": "Status must be Waiting, Called or Completed."
  }
};

/** Map a kschema validation error message to a user-facing sentence. */
export const friendlyValidationMessage = (raw) => {
  const message = String(raw ?? "").replace(/^Insert failed \[[^\]]+\]:\s*/, "");
  const [field, ...rest] = message.split(" ");
  const detail = rest.join(" ");
  const table = FRIENDLY[field];
  if (table) {
    const hit = Object.keys(table).find((key) => detail.startsWith(key));
    if (hit) return table[hit];
  }
  return message || "Invalid appointment data.";
};

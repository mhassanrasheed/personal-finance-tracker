#!/usr/bin/env node
/**
 * Blocks commits that could leak personal financial data. Runs in the pre-commit hook and in CI.
 *
 *   node scripts/check-private-data.mjs            # checks staged files (pre-commit)
 *   node scripts/check-private-data.mjs --all      # checks every tracked and new (not ignored) file
 *
 * It complements secretlint/gitleaks (which find API keys and tokens) by catching things that
 * are personal but not "secrets": bank exports, statements, card numbers, sort codes.
 * To allow a deliberate synthetic example on one line, add the marker: privacy-check-ignore
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const all = process.argv.includes("--all");
const files = execFileSync(
  "git",
  all ? ["ls-files", "--cached", "--others", "--exclude-standard", "-z"] : ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean);

/** Files that must never be committed, wherever they are. */
const FORBIDDEN_PATHS = [
  [/(^|\/)\.env($|\.(?!example$))/, "environment file with secrets"],
  [/\.(pem|key|p12|pfx|crt)$/i, "private key or certificate"],
  [/(^|\/)secrets\//, "secrets folder"],
  [/(^|\/)(imports|exports|statements|backups|private-data)\//, "folder for real financial data"],
  [/\.(sql\.gz|dump|backup)$/i, "database backup"],
];

/** Data files are only allowed under test/fixtures/synthetic/. */
const DATA_FILE = /\.(csv|xlsx|xls|ofx|qif|qfx|pdf)$/i;
const SYNTHETIC_DIR = /^test\/fixtures\/synthetic\//;

const SKIP_CONTENT = /(^|\/)(package-lock\.json|drizzle\/meta\/.*\.json)$/;

function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const CONTENT_CHECKS = [
  {
    why: "UK sort code",
    test: (line) => /\b\d{2}-\d{2}-\d{2}\b/.test(line),
  },
  {
    why: "UK account number next to a sort code or 'account'",
    test: (line) => /(sort|account|acct)[^\n]{0,20}\b\d{8}\b/i.test(line),
  },
  {
    why: "card number (passes Luhn check)",
    test: (line) =>
      [...line.matchAll(/\b(?:\d[ -]?){13,19}\b/g)].some((m) => {
        const digits = m[0].replace(/\D/g, "");
        return digits.length >= 13 && digits.length <= 19 && luhn(digits);
      }),
  },
  {
    why: "IBAN",
    test: (line) => /\b[A-Z]{2}\d{2}[A-Z]{4}\d{14}\b/.test(line),
  },
];

const problems = [];

for (const file of files) {
  for (const [re, why] of FORBIDDEN_PATHS) {
    if (re.test(file)) problems.push(`${file}: ${why} must not be committed`);
  }
  if (DATA_FILE.test(file) && !SYNTHETIC_DIR.test(file)) {
    problems.push(`${file}: data files are only allowed in test/fixtures/synthetic/`);
  }
  if (SKIP_CONTENT.test(file)) continue;

  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue; // deleted or unreadable
  }
  if (text.includes("\0")) continue; // binary

  text.split("\n").forEach((line, i) => {
    if (line.includes("privacy-check-ignore")) return;
    for (const check of CONTENT_CHECKS) {
      if (check.test(line)) problems.push(`${file}:${i + 1}: looks like a ${check.why}`);
    }
  });
}

if (problems.length) {
  console.error("Private data check failed:\n");
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    "\nRemove the data, use synthetic values, or add 'privacy-check-ignore' to a line that is deliberately fake.",
  );
  process.exit(1);
}
console.log(`Private data check passed (${files.length} file${files.length === 1 ? "" : "s"}).`);

#!/usr/bin/env node
// Creates the first CEO account in a hosted Supabase project.
//
//   npm run create:ceo -- --email you@example.com "Your Full Name"
//
// Run it on your own computer, once, before the website goes live. It needs the
// project's service role key, so the key must be removed from the computer afterwards.
// The password is typed in hidden, sent once over HTTPS, and is never printed,
// logged or written anywhere.
import readline from "node:readline";
import { Writable } from "node:stream";
import path from "node:path";

export class CreateCeoError extends Error {
  constructor(code, message, { userId = null } = {}) {
    super(message);
    this.code = code;
    this.userId = userId;
  }
}

/** The password must be strong: this account can do anything in the academy. */
export function passwordProblem(password) {
  if (typeof password !== "string" || password.length < 12) return "The password must be at least 12 characters long.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "The password must include an uppercase letter, a lowercase letter and a number.";
  }
  if (/password|nairastock|1234|qwerty/i.test(password)) return "That password is too easy to guess.";
  return null;
}

const isLocalhost = (url) => ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);

/**
 * @param {{ url: string, serviceKey: string, email: string, password: string, fullName: string, fetchImpl?: typeof fetch }} input
 * @returns {Promise<{ id: string, email: string, role: "ceo" }>}
 */
export async function createCeo({ url, serviceKey, email, password, fullName, fetchImpl = fetch }) {
  let base;
  try {
    base = new URL(String(url ?? ""));
  } catch {
    throw new CreateCeoError("invalid_url", "SUPABASE_URL is not a valid web address.");
  }
  // The password travels with this request: never allow an unencrypted connection, except on this machine.
  if (base.protocol !== "https:" && !(base.protocol === "http:" && isLocalhost(base))) {
    throw new CreateCeoError("insecure_url", "The project address must start with https:// so the password cannot be read in transit.");
  }
  if (!serviceKey || serviceKey.length < 20) throw new CreateCeoError("missing_key", "SUPABASE_SERVICE_ROLE_KEY is missing. It is in the project's settings under API keys.");
  const address = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) throw new CreateCeoError("invalid_email", "Enter a valid email address for the CEO.");
  if (!fullName || String(fullName).trim().length < 2) throw new CreateCeoError("invalid_name", "Enter the CEO's full name.");
  const problem = passwordProblem(password);
  if (problem) throw new CreateCeoError("weak_password", problem);

  const headers = { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" };
  const created = await fetchImpl(`${base.origin}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: address, password, email_confirm: true, user_metadata: { full_name: String(fullName).trim() } }),
  });
  const user = await created.json().catch(() => ({}));
  if (created.status === 422) {
    throw new CreateCeoError("user_exists", "An account with that email address already exists. If it is yours, sign in and have another CEO assign the role, or run the command with a different address.");
  }
  if (!created.ok || !user?.id) {
    throw new CreateCeoError("user_not_created", "The account could not be created. Check the address and the service role key, then try again.");
  }

  // Only the service key can appoint the first CEO, and it refuses if a CEO already exists.
  const appointed = await fetchImpl(`${base.origin}/rest/v1/rpc/bootstrap_first_ceo`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_user_id: user.id }),
  });
  const outcome = await appointed.json().catch(() => ({}));
  if (!appointed.ok) {
    const already = /active CEO|already/i.test(String(outcome?.message ?? ""));
    throw new CreateCeoError(
      already ? "ceo_exists" : "not_appointed",
      already
        ? "This project already has an active CEO, so a second one was not created automatically. The new account exists as an ordinary student account; the sitting CEO can change its role from the Staff page."
        : "The account was created but could not be made CEO. Run the command again, or ask Supabase support if it keeps failing.",
      { userId: user.id },
    );
  }
  return { id: String(user.id), email: address, role: "ceo" };
}

/** Asks for the password without showing it on screen. */
export function promptHidden(question) {
  return new Promise((resolve) => {
    const muted = new Writable({
      write(chunk, _encoding, done) {
        // The question itself is shown; everything typed after it is hidden.
        if (String(chunk).startsWith(question)) process.stdout.write(String(chunk));
        done();
      },
    });
    const lines = readline.createInterface({ input: process.stdin, output: muted, terminal: true });
    lines.question(question, (answer) => {
      lines.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main(argv) {
  const args = argv.slice(2);
  const value = (flag) => {
    const index = args.indexOf(flag);
    return index === -1 ? undefined : args[index + 1];
  };
  // Settings may come from the environment or from a local file that is never committed.
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(path.resolve(file));
      break;
    } catch {
      // No such file: the environment is used as it is.
    }
  }
  const email = value("--email") ?? args.find((argument) => argument.includes("@"));
  const fullName = args.filter((argument) => !argument.startsWith("--") && !argument.includes("@") && argument !== value("--email")).join(" ");
  if (!email || !fullName) {
    console.log(`
  Creates the first CEO account.

    npm run create:ceo -- --email you@example.com "Your Full Name"

  Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment or in a local .env file.
`);
    return 2;
  }
  let password;
  if (args.includes("--password-stdin")) {
    password = (await new Promise((resolve) => {
      let text = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => (text += chunk));
      process.stdin.on("end", () => resolve(text));
    })).replace(/\r?\n$/, "");
  } else {
    process.stdout.write("Choose a password for the CEO account (at least 12 characters).\n");
    password = await promptHidden("Password: ");
    const again = await promptHidden("Repeat password: ");
    if (password !== again) {
      console.log("The two passwords did not match. Nothing was created.");
      return 1;
    }
  }
  try {
    const account = await createCeo({
      url: process.env.SUPABASE_URL,
      serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      email,
      password,
      fullName,
    });
    console.log(`\n  CEO account created for ${account.email}.\n`);
    console.log("  Next steps:");
    console.log("   1. Sign in at the website and open the command centre.");
    console.log("   2. Confirm the promotion partner, the registration deadline, the enquiry");
    console.log("      phone number and the bank-transfer details before publishing them.");
    console.log("   3. Remove the service role key from this computer. It is not needed again.\n");
    return 0;
  } catch (error) {
    console.error(`\n  Not done: ${error instanceof CreateCeoError ? error.message : "Something went wrong. Check the address and the service role key, then try again."}\n`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  process.exitCode = await main(process.argv);
}

// npm run dev — the website and the local environment together, in one command.
//
//   http://localhost:5173   the website
//   http://127.0.0.1:54321 the local sign-in, data API, server functions and storage
//
// The browser only ever talks to the website's own address; the data and function
// requests are forwarded to the local environment from there.
import { createServer } from "vite";
import { startLocalStack } from "./server.mjs";

const SITE = "http://localhost:5173";
const FORWARDED = ["/rest", "/auth", "/functions", "/r2", "/.well-known/jwks.json"];

const stack = await startLocalStack({ websiteOrigin: SITE });
const vite = await createServer({
  server: {
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(FORWARDED.map((prefix) => [prefix, { target: stack.base }])),
  },
});
await vite.listen();

console.log("");
console.log("  NairaStock Academy — local environment");
console.log(`  Website:              ${SITE}`);
console.log(`  Data and functions:   ${stack.base}`);
console.log("");
console.log("  Everything here is make-believe and lives only on this computer.");
console.log("  Sign-in, data, functions and storage reset each time this starts.");
console.log("");
console.log("  Local accounts — a new password is generated on every start:");
console.log("");
for (const account of stack.accounts) console.log(`    ${account.role.padEnd(20)} ${account.email.padEnd(30)} ${account.password}`);
console.log("");
console.log("  The promotion partner, registration deadline, enquiry phone and bank details");
console.log("  still need confirming by the CEO account inside the application, as in production.");
console.log("");

const stop = async () => {
  await vite.close();
  await stack.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

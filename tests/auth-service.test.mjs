import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { parseAuthIdentifier, loginCredentials, phoneLoginCredentials } from "../lib/auth-identifier.ts";

// Exercise the real service with a fake Supabase boundary; no network or credentials.
function loadService(auth) {
  const source = readFileSync(new URL("../lib/services/auth-service.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require(name) {
      if (name === "@/lib/supabase/client") return { createClient: () => ({ auth }) };
      if (name === "@/lib/auth-identifier") return { parseAuthIdentifier, loginCredentials, phoneLoginCredentials };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

test("phone login submits internal login credentials with the existing password", async () => {
  const calls = [];
  const user = { id: "existing-user" };
  const service = loadService({ signInWithPassword: async (request) => {
    calls.push(JSON.parse(JSON.stringify(request)));
    return { data: { user }, error: null };
  } });
  assert.equal((await service.signIn(" +63 912 345 6789 ", "secret")).user, user);
  await service.signIn("09123456789", "secret");
  assert.deepEqual(calls, [
    { email: "phone-639123456789@phone.kita-ani.invalid", password: "secret" },
    { email: "phone-639123456789@phone.kita-ani.invalid", password: "secret" },
  ]);
  assert.ok((await service.signIn("091234567890", "secret")).error);
  assert.equal((await service.signIn("admin@example.com", "secret")).user, user);
  assert.deepEqual(calls[2], { email: "admin@example.com", password: "secret" });
  assert.equal(calls.length, 3);
});

test("phone signup uses an internal login and preserves contact metadata", async () => {
  let request;
  const service = loadService({ signUp: async (value) => {
    request = JSON.parse(JSON.stringify(value));
    return { data: { user: { id: "phone-user" }, session: {} }, error: null };
  } });
  const result = await service.signUp("09123456789", "secret", "buyer", "Buyer");
  assert.deepEqual(request, {
    email: "phone-639123456789@phone.kita-ani.invalid", password: "secret",
    options: { data: { full_name: "Buyer", role: "buyer", phone: "+639123456789" } },
  });
  assert.equal(result.error, null);
});

test("email signup uses the real email and omits phone metadata", async () => {
  const calls = [];
  const user = { id: "email-user" };
  const service = loadService({ signUp: async (value) => {
    calls.push(JSON.parse(JSON.stringify(value)));
    return { data: { user, session: null }, error: null };
  } });

  const result = await service.signUp(" Farmer@Example.COM ", "secret", "farmer", "Farmer");

  assert.equal(result.user, user);
  assert.equal(result.error, null);
  assert.deepEqual(calls, [{
    email: "farmer@example.com",
    password: "secret",
    options: { data: { full_name: "Farmer", role: "farmer" } },
  }]);
});

test("email signup can require confirmation without reporting an error", async () => {
  let calls = 0;
  const service = loadService({ signUp: async () => {
    calls++;
    return { data: { user: { id: "email-user" }, session: null }, error: null };
  } });
  const result = await service.signUp("farmer@example.com", "secret", "farmer", "Farmer");
  assert.equal(result.error, null);
  assert.equal(result.user.id, "email-user");
  assert.equal(result.needsEmailConfirmation, true);
  assert.equal(calls, 1);
});

test("confirmation misconfiguration reports administrator guidance", async () => {
  const service = loadService({ signUp: async () => ({
    data: { user: { id: "unconfirmed" }, session: null }, error: null,
  }) });
  const result = await service.signUp("09123456789", "secret", "farmer", "Farmer");
  assert.match(result.error.message, /administrator assistance/);
});

test("provider errors propagate without reporting successful signup", async () => {
  const error = new Error("Phone already registered");
  const service = loadService({ signUp: async () => ({ data: { user: null }, error }) });
  const result = await service.signUp("09123456789", "secret", "farmer", "Farmer");
  assert.equal(result.error, error);
  assert.equal(result.user, null);
});

import { expect, it } from "bun:test";
import { isDemoCredentialSignInAllowed, runDemoCredentialSignIn } from "./demo-sign-in-gate";

it("keeps the demo permission local to the internal sign-in even on failure", async () => {
  const internal = runDemoCredentialSignIn(async () => {
    await Promise.resolve();
    expect(isDemoCredentialSignInAllowed()).toBe(true);
    throw new Error("failed login");
  });
  expect(isDemoCredentialSignInAllowed()).toBe(false);
  await expect(internal).rejects.toThrow("failed login");
  expect(isDemoCredentialSignInAllowed()).toBe(false);
});

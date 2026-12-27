import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

// Next can load separate route bundles while reusing one Better Auth instance.
// Share the storage, never the permission, which stays scoped to the async call.
const state = globalThis as typeof globalThis & {
  documentAssistantDemoGate?: AsyncLocalStorage<boolean>;
};
const demoCredentialSignIn = (state.documentAssistantDemoGate ??= new AsyncLocalStorage<boolean>());

export function runDemoCredentialSignIn<T>(work: () => Promise<T>) {
  return demoCredentialSignIn.run(true, work);
}

export function isDemoCredentialSignInAllowed() {
  return demoCredentialSignIn.getStore() === true;
}

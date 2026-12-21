import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

const demoCredentialSignIn = new AsyncLocalStorage<boolean>();

export function runDemoCredentialSignIn<T>(work: () => Promise<T>) {
  return demoCredentialSignIn.run(true, work);
}

export function isDemoCredentialSignInAllowed() {
  return demoCredentialSignIn.getStore() === true;
}

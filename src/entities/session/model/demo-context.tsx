"use client";
import { createContext, useContext, type ReactNode } from "react";
const DemoContext = createContext(false);
const KeysContext = createContext(true);
const AccountContext = createContext(false);
const OwnerContext = createContext<string | undefined>(undefined);
export function useWorkspaceOwner() {
  return useContext(OwnerContext);
}
export function useAccountLogin() {
  return useContext(AccountContext);
}
export function usePersonalKeys() {
  return useContext(KeysContext);
}
export function DemoProvider({
  owner,
  demo,
  personalKeys = true,
  accountLogin = false,
  children,
}: {
  owner?: string;
  demo: boolean;
  personalKeys?: boolean;
  accountLogin?: boolean;
  children: ReactNode;
}) {
  return (
    <OwnerContext.Provider value={owner}>
      <DemoContext.Provider value={demo}>
        <AccountContext.Provider value={accountLogin}>
          <KeysContext.Provider value={personalKeys}>{children}</KeysContext.Provider>
        </AccountContext.Provider>
      </DemoContext.Provider>
    </OwnerContext.Provider>
  );
}
export function useDemo() {
  return useContext(DemoContext);
}

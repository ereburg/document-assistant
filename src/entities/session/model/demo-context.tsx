"use client";
import { createContext, useContext, type ReactNode } from "react";
const DemoContext = createContext(false);
const KeysContext = createContext(true);
export function usePersonalKeys() {
  return useContext(KeysContext);
}
export function DemoProvider({
  demo,
  personalKeys = true,
  children,
}: {
  demo: boolean;
  personalKeys?: boolean;
  children: ReactNode;
}) {
  return (
    <DemoContext.Provider value={demo}>
      <KeysContext.Provider value={personalKeys}>{children}</KeysContext.Provider>
    </DemoContext.Provider>
  );
}
export function useDemo() {
  return useContext(DemoContext);
}

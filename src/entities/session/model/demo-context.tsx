"use client";
import { createContext, useContext, type ReactNode } from "react";
const DemoContext = createContext(false);
export function DemoProvider({ demo, children }: { demo: boolean; children: ReactNode }) {
  return <DemoContext.Provider value={demo}>{children}</DemoContext.Provider>;
}
export function useDemo() {
  return useContext(DemoContext);
}

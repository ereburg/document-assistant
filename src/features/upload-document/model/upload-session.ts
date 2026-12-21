"use client";

import { useSyncExternalStore } from "react";

export type UploadSession = {
  active: boolean;
  fileName: string | null;
  progress: number | null;
  awaitDocuments: boolean;
};

const idle: UploadSession = {
  active: false,
  fileName: null,
  progress: null,
  awaitDocuments: false,
};

let snapshot: UploadSession = idle;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function getUploadSession() {
  return snapshot;
}

export function subscribeUploadSession(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function useUploadSession() {
  return useSyncExternalStore(subscribeUploadSession, getUploadSession, () => idle);
}

export function beginUpload(fileName: string) {
  snapshot = { active: true, fileName, progress: 0, awaitDocuments: false };
  emit();
}

export function setUploadProgress(progress: number) {
  if (!snapshot.active) return;
  snapshot = { ...snapshot, progress };
  emit();
}

export function markUploadAwaitingDocuments() {
  if (!snapshot.active) return;
  snapshot = { ...snapshot, awaitDocuments: true };
  emit();
}

export function finishUpload() {
  snapshot = idle;
  emit();
}

export function finishUploadAfterDocuments() {
  if (snapshot.awaitDocuments) finishUpload();
}

import { beforeEach, describe, expect, it } from "bun:test";
import {
  beginUpload,
  finishUpload,
  finishUploadAfterDocuments,
  getUploadSession,
  markUploadAwaitingDocuments,
  setUploadProgress,
} from "./upload-session";

describe("upload session", () => {
  beforeEach(() => {
    finishUpload();
  });

  it("starts immediately and keeps the filename until the documents screen arrives", () => {
    beginUpload("rules.pdf");
    expect(getUploadSession()).toMatchObject({ active: true, fileName: "rules.pdf", progress: 0 });

    setUploadProgress(0.4);
    markUploadAwaitingDocuments();
    expect(getUploadSession()).toMatchObject({ active: true, progress: 0.4, awaitDocuments: true });

    finishUploadAfterDocuments();
    expect(getUploadSession().active).toBe(false);
  });

  it("clears immediately when the upload stays on the current screen", () => {
    beginUpload("notes.md");
    finishUpload();
    expect(getUploadSession()).toMatchObject({ active: false, fileName: null });
  });
});

import { useEffect, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@context/ui/button";
import { exportCopy, importCopy } from "./backup";
import { StorageIssue, type Preferences } from "./storage";
import { Modal } from "./controls";
import type { Library } from "./model";

function Capacity() {
  const [estimate, set] = useState<StorageEstimate>();
  useEffect(() => {
    let mounted = true;
    void navigator.storage
      ?.estimate?.()
      .then((value) => {
        if (mounted) set(value);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  const { usage, quota } = estimate ?? {};
  if (!quota || usage === undefined) return <small>Браузер не сообщил доступный объём.</small>;
  const available = Math.max(0, quota - usage);
  const low = available < 16 * 1024 * 1024;
  const size = new Intl.NumberFormat("ru", {
    maximumFractionDigits: 1,
    style: "unit",
    unit: available >= 1e9 ? "gigabyte" : "megabyte",
  }).format(available / (available >= 1e9 ? 1e9 : 1e6));
  return (
    <small role="status">
      По оценке браузера, для этого сайта доступно ещё {size}.
      {low && " Мало места. Перед загрузкой скачайте копию и освободите место."}
    </small>
  );
}

type Backup = Awaited<ReturnType<typeof importCopy>>;
type Props = {
  data: Library;
  preferences: Preferences;
  temporary: boolean;
  run: (task: () => Promise<void>) => Promise<void>;
  restore: (copy: Backup) => Promise<void>;
};

export function DataTools({ data, preferences, temporary, run, restore }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [copy, set] = useState<Backup>();
  function download() {
    void run(async () => {
      const blob = await exportCopy(data, preferences);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "context-" + new Date().toISOString().slice(0, 10) + ".context";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    });
  }
  function inspect(file: File) {
    void run(async () => {
      try {
        set(await importCopy(file));
      } catch (e) {
        if (e instanceof StorageIssue) throw e;
        throw new StorageIssue("Не удалось прочитать копию. Данные не изменены.");
      }
    });
  }
  return (
    <>
      {!temporary && <Capacity />}
      <hr />
      <h3>Резервная копия</h3>
      <p>
        Файл .context включает свои PDF и примеры, распознанный текст, диалоги обоих разделов и настройки.
        Копия не зашифрована. Храните её в безопасном месте.
      </p>
      <div className="backup-actions">
        <Button
          className="outline"
          variant="outline"
          onClick={download}
          disabled={!data.documents.length && !data.chats.length}
        >
          <Download />
          Скачать копию
        </Button>
        <Button className="outline" variant="outline" onClick={() => input.current?.click()}>
          <Upload />
          Восстановить
        </Button>
        <input
          hidden
          ref={input}
          aria-label="Резервная копия"
          type="file"
          accept=".context"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) inspect(file);
          }}
        />
      </div>
      {copy && (
        <Modal name="Восстановление" close={() => set(undefined)}>
          <h3>Заменить библиотеку?</h3>
          <p>
            В копии документов — {copy.data.documents.length}, диалогов — {copy.data.chats.length}. Файлы и
            диалоги обоих разделов, а также настройки будут заменены.{" "}
            {temporary ? "Копия откроется только в этой вкладке." : ""}
          </p>
          <div className="row">
            <button onClick={() => set(undefined)}>Отмена</button>
            <button
              className="primary"
              onClick={() => {
                set(undefined);
                void run(() => restore(copy));
              }}
            >
              Заменить
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

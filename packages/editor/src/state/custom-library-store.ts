import { useCallback, useEffect, useRef, useState } from "react";
import { ResultAsync } from "neverthrow";
import { emptyLibrary, parseLibrary, type CustomLibrary } from "../model/custom-library";

// Its own database, so the library never forces a workspace schema upgrade.
const DB_NAME = "dumb-diagrams.custom-icons";
const STORE = "library";
const KEY = "library";

export type LibraryStorageError = { message: string; cause?: unknown };

const unavailable = (cause: unknown): LibraryStorageError => ({
  message: "This browser would not store the icon library. Check private browsing and storage settings.",
  cause,
});

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Read, and optionally replace, the library inside one transaction so two tabs cannot lose each other's icons. */
async function transact(change?: (library: CustomLibrary) => CustomLibrary): Promise<CustomLibrary> {
  const db = await open();
  return new Promise<CustomLibrary>((resolve, reject) => {
    const transaction = db.transaction(STORE, change ? "readwrite" : "readonly");
    const store = transaction.objectStore(STORE);
    const read = store.get(KEY);
    let library = emptyLibrary();
    read.onsuccess = () => {
      library = parseLibrary(read.result);
      if (!change) return;
      library = change(library);
      store.put(library, KEY);
    };
    transaction.oncomplete = () => resolve(library);
    transaction.onabort = () => reject(transaction.error);
  }).finally(() => db.close());
}

export function loadLibrary(): ResultAsync<CustomLibrary, LibraryStorageError> {
  return ResultAsync.fromPromise(
    Promise.resolve().then(() => transact()),
    unavailable,
  );
}

export function changeLibrary(
  change: (library: CustomLibrary) => CustomLibrary,
): ResultAsync<CustomLibrary, LibraryStorageError> {
  return ResultAsync.fromPromise(
    Promise.resolve().then(() => transact(change)),
    unavailable,
  );
}

export function useCustomLibrary(onError: (message: string) => void) {
  const [library, setLibrary] = useState<CustomLibrary>(emptyLibrary);
  const report = useRef(onError);
  report.current = onError;

  /** Show the stored library, or report why it could not be read or written. */
  const settle = useCallback(
    (pending: ResultAsync<CustomLibrary, LibraryStorageError>) =>
      pending.match(
        (stored) => {
          setLibrary(stored);
          return true;
        },
        (error) => {
          console.error("Custom icon library failed", error.cause);
          report.current(error.message);
          return false;
        },
      ),
    [],
  );

  useEffect(() => {
    const refresh = () => void settle(loadLibrary());
    refresh();
    // Another tab may have changed the library while this one was in the background.
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [settle]);

  const change = useCallback(
    (update: (current: CustomLibrary) => CustomLibrary) => settle(changeLibrary(update)),
    [settle],
  );

  return { library, change };
}

"use client";
import { useEffect, useState, useRef } from "react";
import Dexie, { type Table } from "dexie";

type Record = { key: string; savedAt: number; data: unknown };
class RecoveryDB extends Dexie {
  drafts!: Table<Record, string>;
  constructor() {
    super("docufree-local-recovery");
    this.version(1).stores({ drafts: "key,savedAt" });
  }
}
let db: RecoveryDB | undefined;
const database = () => (db ??= new RecoveryDB());

// Explicit opt-in: sensitive documents are never persisted by default.
export function useRecovery<T>(
  key: string,
  data: T | undefined,
  restore: (value: T) => void,
) {
  const [enabled, setEnabledState] = useState(false);
  const savingEnabled = useRef(false);
  const saved = useRef<T | undefined>(undefined);
  function setEnabled(value: boolean) {
    savingEnabled.current = value;
    setEnabledState(value);
  }
  const [available, setAvailable] = useState(false);
  const [status, setStatus] = useState("");
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  }, [data]);
  useEffect(() => {
    let live = true;
    database()
      .drafts.get(key)
      .then((record) => {
        if (live) setAvailable(!!record);
      })
      .catch(() => {
        if (live) setStatus("Local recovery storage unavailable.");
      });
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    if (!enabled || data === undefined) return;
    const save = () => {
      if (
        savingEnabled.current &&
        latest.current !== undefined &&
        latest.current !== saved.current
      ) {
        const current = latest.current;
        saved.current = current;
        void database()
          .drafts.put({ key, savedAt: Date.now(), data: current })
          .then(() => {
            if (savingEnabled.current) {
              setAvailable(true);
              setStatus("Saved on this device");
            }
          })
          .catch(() => {
            saved.current = undefined;
            if (savingEnabled.current)
              setStatus(
                "Local save failed (storage may be full). Export your work.",
              );
          });
      }
    };
    const timer = window.setTimeout(save, 500);
    // IDB is asynchronous; pagehide is best effort. Periodic checkpoints cover crashes.
    window.addEventListener("pagehide", save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [enabled, key, data]);
  useEffect(() => {
    if (!enabled) return;
    const interval = window.setInterval(() => {
      const current = latest.current;
      if (
        !savingEnabled.current ||
        current === undefined ||
        current === saved.current
      )
        return;
      saved.current = current;
      void database()
        .drafts.put({ key, savedAt: Date.now(), data: current })
        .then(() => {
          if (savingEnabled.current) {
            setAvailable(true);
            setStatus("Saved on this device");
          }
        })
        .catch(() => {
          saved.current = undefined;
          if (savingEnabled.current)
            setStatus("Local save failed. Export your work.");
        });
    }, 2000);
    return () => window.clearInterval(interval);
  }, [enabled, key]);
  async function recover() {
    try {
      const entry = await database().drafts.get(key);
      if (!entry) {
        setAvailable(false);
        setStatus("No local draft found.");
        return;
      }
      restore(entry.data as T);
      setEnabled(true);
      setStatus("Recovered local draft");
    } catch {
      setStatus("Could not recover the saved draft.");
    }
  }
  async function clear() {
    setEnabled(false);
    saved.current = undefined;
    try {
      await database().drafts.delete(key);
      setAvailable(false);
      setStatus("Local recovery cleared");
    } catch {
      setStatus("Could not clear local recovery.");
    }
  }
  return { enabled, available, status, setEnabled, recover, clear };
}

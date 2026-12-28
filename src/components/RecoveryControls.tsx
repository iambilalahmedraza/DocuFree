"use client";
export default function RecoveryControls({
  control,
}: {
  control: {
    enabled: boolean;
    available: boolean;
    status: string;
    setEnabled: (v: boolean) => void;
    recover: () => Promise<void>;
    clear: () => Promise<void>;
  };
}) {
  return (
    <div className="recovery-controls">
      <label title="Stores a recovery copy in this browser. Do not enable on a shared device.">
        <input
          type="checkbox"
          checked={control.enabled}
          onChange={(e) => control.setEnabled(e.target.checked)}
        />{" "}
        Local autosave
      </label>
      {control.available && (
        <>
          <button
            type="button"
            className="editor-tool"
            onClick={() => void control.recover()}
          >
            Recover draft
          </button>
          <button
            type="button"
            className="editor-tool"
            onClick={() => void control.clear()}
          >
            Clear draft
          </button>
        </>
      )}
      {control.status && (
        <span role="status" aria-live="polite">
          {control.status}
        </span>
      )}
    </div>
  );
}

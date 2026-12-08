import { useState } from "react";

const KEY = "dd-studio-mobile-note";

/** Phones only (CSS decides): Studio is for reviewing there, drawing is better on a computer. */
export function MobileNote() {
  const [shown, setShown] = useState(() => {
    try {
      return !localStorage.getItem(KEY);
    } catch {
      return true;
    }
  });
  if (!shown) return null;
  return (
    <div className="mobile-note" role="note">
      <p>
        <strong>Phone support comes second.</strong> It works well for reviewing diagrams; for drawing them, we
        recommend a computer.
      </p>
      <button
        type="button"
        aria-label="Dismiss note"
        onClick={() => {
          setShown(false);
          try {
            localStorage.setItem(KEY, "1");
          } catch {
            /* private mode: the note simply returns next visit */
          }
        }}
      >
        Got it
      </button>
    </div>
  );
}

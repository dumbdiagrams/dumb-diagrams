import { isTypingField } from "../interactions/use-studio-shortcuts";
import { IconClose } from "./icons";

export function FloatingPanel({
  title,
  subtitle,
  onClose,
  onCloseAnimationEnd,
  children,
  className = "",
  width = 300,
  closing = false,
  icon,
}: {
  title: string;
  subtitle?: string;
  onClose?: () => void;
  onCloseAnimationEnd?: () => void;
  children: React.ReactNode;
  className?: string;
  width?: number;
  closing?: boolean;
  icon?: React.ReactNode;
}) {
  const isLeftDrawer =
    className.includes("drawer-sheet") && !className.includes("edge-sheet") && !className.includes("inspector-sheet");

  return (
    <aside
      className={`floating-panel ${className}${closing ? " is-closing" : ""}`}
      style={{ width }}
      role="dialog"
      aria-label={title}
      onKeyDown={(event) => {
        // In a left panel, Escape first leaves the field being typed in; the next press closes the panel.
        if (!isLeftDrawer || event.key !== "Escape" || event.defaultPrevented) return;
        const field = event.target as HTMLElement;
        if (!isTypingField(field)) return;
        event.preventDefault();
        field.blur();
      }}
      onAnimationEnd={(event) => {
        if (
          !closing ||
          event.currentTarget !== event.target ||
          event.animationName !== (isLeftDrawer ? "drawer-out-left" : "drawer-out-right")
        ) {
          return;
        }
        onCloseAnimationEnd?.();
      }}
    >
      <header className="floating-panel-header">
        {icon && <span className="floating-panel-icon">{icon}</span>}
        <div>
          <h2 title={title}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="floating-panel-actions" data-panel-actions />
        {onClose && (
          <button type="button" className="icon-button subtle" onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        )}
      </header>
      <div className="floating-panel-body">{children}</div>
    </aside>
  );
}

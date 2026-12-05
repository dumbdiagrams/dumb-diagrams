import type { MouseEvent } from "react";

/**
 * Catalog cards are dragged onto the canvas, so a click with a pointer only says how.
 * The keyboard cannot drag: pressing a focused card (a click with no pointer count) still adds it.
 */
export function cardClick(add: () => void, hint: () => void) {
  return (event: MouseEvent) => {
    if (event.detail === 0) add();
    else hint();
  };
}

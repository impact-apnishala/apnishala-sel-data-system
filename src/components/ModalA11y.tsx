"use client";

import { useEffect } from "react";

const focusable = "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function ModalA11y() {
  useEffect(() => {
    function currentModal() { return document.querySelector<HTMLElement>(".modal-backdrop:last-of-type .modal") || document.querySelector<HTMLElement>(".modal-backdrop .modal"); }
    function onKeyDown(event: KeyboardEvent) {
      const modal = currentModal();
      if (!modal) return;
      if (event.key === "Escape") {
        event.preventDefault();
        const request = new CustomEvent("modal-request-close", { cancelable: true });
        if (!modal.dispatchEvent(request)) return;
        (modal.querySelector<HTMLElement>("[data-modal-close]") || modal.querySelector<HTMLElement>(".icon-button"))?.click();
        return;
      }
      if (event.key !== "Tab") return;
      const items = Array.from(modal.querySelectorAll<HTMLElement>(focusable)).filter((item) => !item.hidden);
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  return null;
}

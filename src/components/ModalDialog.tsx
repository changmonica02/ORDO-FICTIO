"use client";
import { useEffect, useRef, type ComponentProps, type RefObject } from "react";

/** Shared native focus/escape lifecycle; content and dismissal policy stay with callers. */
export default function ModalDialog({ open = true, onDismiss, busy = false, dismissOnBackdrop = false, dialogRef, returnFocusRef, children, ...props }: Omit<ComponentProps<"dialog">, "ref" | "open"> & {
  open?: boolean; onDismiss: () => void; busy?: boolean; dismissOnBackdrop?: boolean | "surface";
  dialogRef?: RefObject<HTMLDialogElement | null>; returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const fallback = useRef<HTMLDialogElement>(null), ref = dialogRef ?? fallback;
  const backdropPress = useRef(false);
  const isBackdrop = (target: EventTarget, dialog: HTMLDialogElement, x: number, y: number) => {
    const rect = dialog.getBoundingClientRect();
    return target === dialog && (dismissOnBackdrop === "surface" || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom);
  };
  useEffect(() => {
    if (!open) return;
    const dialog = ref.current, scope = dialog?.getRootNode() as Document | ShadowRoot | undefined;
    const trigger = returnFocusRef?.current ?? scope?.activeElement as HTMLElement | null;
    if (!dialog?.open) dialog?.showModal();
    const viewport = window.visualViewport;
    const adjustForKeyboard = () => {
      if (!dialog || !viewport) return;
      const focused = dialog.contains(scope?.activeElement??null) && scope?.activeElement;
      const typing = focused instanceof HTMLElement &&
        focused.matches('textarea, [contenteditable="true"], input:not([type]), input[type="text"], input[type="number"], input[type="password"], input[type="url"], input[type="email"], input[type="search"], input[type="tel"]');
      const keyboardOpen = (typing || dialog.hasAttribute("data-keyboard-viewport")) && viewport.scale === 1 && window.innerHeight - viewport.height > 120;
      dialog.toggleAttribute("data-keyboard-viewport", !!keyboardOpen);
      if (keyboardOpen) {
        dialog.style.setProperty("--dialog-viewport-top", viewport.offsetTop + "px");
        dialog.style.setProperty("--dialog-viewport-height", viewport.height + "px");
        if (typing) {
          const field = focused.getBoundingClientRect();
          const bounds = dialog.getBoundingClientRect();
          if (field.bottom > bounds.bottom || field.top < bounds.top) {
            focused.scrollIntoView({ block: "nearest", inline: "nearest" });
          }
        }
      }
    };
    viewport?.addEventListener("resize", adjustForKeyboard);
    viewport?.addEventListener("scroll", adjustForKeyboard);
    dialog?.addEventListener("focusin", adjustForKeyboard);
    return () => {
      viewport?.removeEventListener("resize", adjustForKeyboard);
      viewport?.removeEventListener("scroll", adjustForKeyboard);
      dialog?.removeEventListener("focusin", adjustForKeyboard);
      dialog?.removeAttribute("data-keyboard-viewport");
      dialog?.close();
      queueMicrotask(() => { if (trigger?.isConnected) trigger.focus(); });
    };
  }, [open, ref, returnFocusRef]);
  return <dialog {...props} className={['interface-dialog',props.className].filter(Boolean).join(' ')} ref={ref} onCancel={event => {
    props.onCancel?.(event);
    if (event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation();
    if (!busy) onDismiss();
  }} onPointerDown={event => {
    props.onPointerDown?.(event);
    backdropPress.current = !event.defaultPrevented && event.isPrimary && event.button === 0 &&
      isBackdrop(event.target, event.currentTarget, event.clientX, event.clientY);
  }} onPointerCancel={event => {
    props.onPointerCancel?.(event);
    backdropPress.current = false;
  }} onClick={event => {
    props.onClick?.(event);
    const startedOnBackdrop = backdropPress.current;
    backdropPress.current = false;
    if (!event.defaultPrevented && !busy && dismissOnBackdrop && startedOnBackdrop &&
      isBackdrop(event.target, event.currentTarget, event.clientX, event.clientY)) onDismiss();
  }}>{children}</dialog>;
}

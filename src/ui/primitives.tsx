"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Slot } from "@radix-ui/react-slot";
import { AlertCircle, Inbox, LoaderCircle, X } from "lucide-react";
import { useId, useRef, type ComponentProps, type KeyboardEventHandler, type ReactNode } from "react";
import { formatDate, useRegister, useToday } from "./context";

export function Button({ variant = "secondary", className = "", asChild, type = "button", ...props }:
  ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost" | "danger"; asChild?: boolean }) {
  const classes = `btn btn-${variant} ${className}`;
  if (asChild) return <Slot className={classes} {...props} />;
  return <button type={type} className={classes} {...props} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small className="muted">{hint}</small>}</label>;
}

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const today = useToday();
  const far = value && Math.abs(Date.parse(value) - Date.parse(today)) > 7 * 86_400_000;
  const { text } = useRegister();
  const id = useId();
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <span className="date-field">
      <input id={id} type="date" className="input" required max="9999-12-31" aria-describedby={far ? id + "-hint" : undefined} value={value}
        onChange={(event) => onChange(event.target.value)} />
      {value && <span className="date-text" aria-hidden="true">{formatDate(value)}</span>}
    </span>
    {far && <p id={id + "-hint"} className="text-sm muted">{text("Овај датум је удаљен више од седам дана од данас. Проверите да ли је исправан.")}</p>}
  </div>;
}

export function Notice({ children, variant = "info" }: { children: ReactNode; variant?: "info" | "error" | "warning" }) {
  return <div className={`notice notice-${variant}`} role={variant === "error" ? "alert" : undefined}>
    <AlertCircle size={18} aria-hidden="true" /> <div>{children}</div>
  </div>;
}

export function Loading() {
  const { text } = useRegister();
  return <div className="panel stack" role="status"><span className="row"><LoaderCircle className="spinner" size={18} aria-hidden="true" />{text("Учитавање…")}</span><div className="skeleton" aria-hidden="true" /></div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="panel empty"><Inbox size={24} aria-hidden="true" /><p>{title}</p>{children}</div>;
}

export function Avatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("");
  return <span className="avatar" aria-hidden="true">{initials}</span>;
}

export function Header({ title, detail, actions }: { title: string; detail?: string; actions?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1>{detail && <p className="muted">{detail}</p>}</div>{actions && <div className="row">{actions}</div>}</div>;
}

export function Modal({ title, description, busy = false, close, children, onKeyDown, restoreFocus }: {
  title: string; description: string; busy?: boolean; close: () => void; children: ReactNode; onKeyDown?: KeyboardEventHandler<HTMLDivElement>; restoreFocus?: () => HTMLElement | null;
}) {
  const { text } = useRegister();
  const content = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const id = useId();
  return <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) close(); }}>
    <Dialog.Portal>
      <div className="modal-overlay" aria-hidden="true" />
      <Dialog.Content ref={content} className="modal stack" aria-describedby={id} onKeyDown={onKeyDown}
        onOpenAutoFocus={(event) => {
          returnFocus.current = document.activeElement as HTMLElement;
          const first = content.current?.querySelector<HTMLElement>(
            "[data-initial-focus], input:not([type=hidden]):enabled, textarea:enabled, select:enabled, button[role=radio]:enabled",
          );
          if (first) { event.preventDefault(); first.focus(); }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          (restoreFocus?.() ?? (returnFocus.current?.isConnected ? returnFocus.current : document.getElementById("content")))?.focus();
        }}
        onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (busy) event.preventDefault(); }}>
        <div className="modal-head">
          <div><Dialog.Title className="text-xl">{title}</Dialog.Title><Dialog.Description id={id} className="muted text-sm">{description}</Dialog.Description></div>
          <Dialog.Close asChild><Button variant="ghost" className="icon-btn" disabled={busy} aria-label={text("Затвори")}><X size={20} /></Button></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function Confirm({ title, description, action, onConfirm, close, busy, error, children, blocked, restoreFocus }: {
  title: string; description: string; action: string; onConfirm: () => void; close: () => void; busy: boolean; error?: string;
  children?: ReactNode; blocked?: boolean; restoreFocus?: () => HTMLElement | null;
}) {
  const { text } = useRegister();
  return <Modal title={title} description={description} busy={busy} close={close} restoreFocus={restoreFocus}>
    {error && <Notice variant="error">{text(error)}</Notice>}
    {children}
    <div className="row">
      <Button data-initial-focus={children ? undefined : ""} onClick={close} disabled={busy}>{text("Откажи")}</Button>
      <Button variant="danger" onClick={onConfirm} disabled={busy || blocked} aria-busy={busy}>{action}</Button>
    </div>
  </Modal>;
}

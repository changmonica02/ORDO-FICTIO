import { Children, cloneElement, isValidElement, useId, type ReactNode } from "react";

export function OutlinedField({ label, children, description, error, className = "" }: {
  label: ReactNode;
  children: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  className?: string;
}) {
  const messageId = useId();
  const message = error ?? description;
  return (
    <label className={"interface-outlined-field " + className}>
      <span className="interface-field-legend">{label}</span>
      {Children.map(children, child => {
        if (!isValidElement<{ type?: string; placeholder?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>(child)) return child;
        const type = child.props.type ?? "text";
        const supportsPlaceholder = child.type === "textarea" ||
          child.type === "input" && ["text", "number", "search", "email", "tel", "url", "password"].includes(type);
        if (child.type !== "input" && child.type !== "textarea" && child.type !== "select") return child;
        return cloneElement(child, {
          placeholder: supportsPlaceholder ? child.props.placeholder || " " : child.props.placeholder,
          "aria-invalid": error ? true : child.props["aria-invalid"],
          "aria-describedby": [child.props["aria-describedby"], message ? messageId : undefined].filter(Boolean).join(" ") || undefined,
        });
      })}
      {message && <span id={messageId} className="mt-1 block text-xs" role={error ? "alert" : undefined}>{message}</span>}
    </label>
  );
}

// Composite controls provide their own focus and value handling.
export function OutlinedFieldGroup({ label, children, description, error, className = "" }: {
  label: ReactNode;
  children: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  className?: string;
}) {
  const messageId = useId();
  const message = error ?? description;
  return (
    <fieldset aria-describedby={message ? messageId : undefined} className={"interface-outlined-group " + className}>
      <legend className="interface-field-legend">{label}</legend>
      {children}
      {message && <p id={messageId} className="mt-1 text-xs" role={error ? "alert" : undefined}>{message}</p>}
    </fieldset>
  );
}

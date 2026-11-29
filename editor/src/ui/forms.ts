// Argument forms, built from each operation's argument schema and its x-ui hints.

import type { Operation, PropertySchema } from "../runtime/catalogue";
import type { Field } from "../runtime/value";
import { h } from "./dom";

export type Args = Record<string, unknown>;

/** Whether an argument is shown (and written to the recipe) for the current argument values. */
export function isVisible(property: PropertySchema, args: Args): boolean {
  const showWhen = property["x-ui"]?.showWhen;
  if (!showWhen) return true;
  return Object.entries(showWhen).every(([key, values]) => values.includes(args[key]));
}

/**
 * Returns a full argument object: every visible argument present, using the current value, else the
 * schema default, else (for a field argument) the first field offered. Arguments that are not visible
 * are removed, because the schema does not allow them.
 */
export function completeArgs(op: Operation, args: Args, fieldsFor: (name: string) => Field[]): Args {
  const out: Args = {};
  // Visibility can depend on arguments that come earlier, so fill in order.
  for (const [name, property] of Object.entries(op.arguments.properties)) {
    if (!isVisible(property, { ...args, ...out })) continue;
    if (args[name] !== undefined) out[name] = args[name];
    else if (property.default !== undefined) out[name] = structuredClone(property.default);
    else if (property["x-ui"]?.widget === "field") out[name] = fieldsFor(name)[0]?.name ?? "";
    else if (property.type === "string") out[name] = "";
  }
  return out;
}

export interface FormContext {
  /** The fields a field argument may offer, with their types. */
  fieldsFor(argument: string): Field[];
  /** All fields that exist before the step, used to tell a missing field from a filtered one. */
  allFields: Field[];
  onChange(name: string, value: unknown, structural: boolean): void;
}

export function argumentForm(op: Operation, args: Args, context: FormContext): HTMLElement {
  const rows = Object.entries(op.arguments.properties)
    .filter(([, property]) => isVisible(property, args))
    .map(([name, property]) => argumentRow(name, property, args[name], context));
  return h("div", { class: "args" }, rows);
}

function argumentRow(name: string, property: PropertySchema, value: unknown, context: FormContext): HTMLElement {
  const ui = property["x-ui"] ?? {};
  const label = ui.label ?? name;
  const change = (v: unknown, structural = false) => context.onChange(name, v, structural);
  let control: HTMLElement;

  if (ui.widget === "field") {
    const offered = context.fieldsFor(name);
    const options = offered.map((f) =>
      h("option", { value: f.name, selected: f.name === value }, `${f.name} (${typeLabel(f)})`),
    );
    if (typeof value === "string" && !offered.some((f) => f.name === value)) {
      const exists = context.allFields.some((f) => f.name === value);
      options.unshift(
        h("option", { value, selected: true }, `${value || "(none)"} ${exists ? "(wrong type)" : "(missing)"}`),
      );
    }
    control = h("select", { onChange: (e: Event) => change((e.target as HTMLSelectElement).value) }, options);
  } else if (property.enum) {
    const labels = ui.optionLabels ?? {};
    const options = property.enum.map((option, i) =>
      h("option", { value: String(i), selected: option === value }, labels[String(option)] ?? String(option)),
    );
    control = h(
      "select",
      {
        onChange: (e: Event) =>
          change(property.enum![Number((e.target as HTMLSelectElement).value)], true),
      },
      options,
    );
  } else if (property.type === "boolean") {
    control = h("input", {
      type: "checkbox",
      checked: value === true,
      onChange: (e: Event) => change((e.target as HTMLInputElement).checked),
    });
  } else if (property.type === "integer") {
    control = h("input", {
      type: "number",
      min: property.minimum,
      max: property.maximum,
      step: 1,
      value: String(value ?? ""),
      onInput: (e: Event) => {
        const text = (e.target as HTMLInputElement).value;
        change(text === "" ? undefined : Number(text));
      },
    });
  } else if (property.type === "array") {
    control = h("textarea", {
      rows: 3,
      title: "One value per line",
      value: Array.isArray(value) ? value.join("\n") : "",
      onInput: (e: Event) => {
        const text = (e.target as HTMLTextAreaElement).value;
        change(text === "" ? [] : text.split("\n"));
      },
    });
  } else {
    control = h("input", {
      type: "text",
      value: String(value ?? ""),
      onInput: (e: Event) => change((e.target as HTMLInputElement).value),
    });
  }
  control.dataset.argument = name;
  return h("label", { class: "arg" }, h("span", { class: "arg-label" }, label), control);
}

export function typeLabel(field: Field): string {
  return field.type === "decimal" ? `decimal(${field.scale})` : field.type;
}


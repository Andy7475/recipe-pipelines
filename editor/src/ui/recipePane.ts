// The recipe pane: one card per step, with its argument form, field chips, errors and failure count.
// Steps can be dragged to a new place, and operations dragged in from the operation list.

import type { StepView } from "../editor/checker";
import { type Operation, operation } from "../runtime/catalogue";
import type { Step } from "../runtime/recipe";
import { h } from "./dom";
import { argumentForm, typeLabel } from "./forms";
import {
  addStep,
  fieldsBefore,
  moveStep,
  removeStep,
  select,
  setArgument,
  shownStep,
  state,
  subscribe,
  toggleStep,
} from "./state";

interface StepCard {
  card: HTMLLIElement;
  form: HTMLElement | null;
  status: HTMLElement;
  badge: HTMLElement;
}

export const recipePane = h("section", { class: "pane recipe" });
const stepList = h("ol", { class: "steps" });
let cards: StepCard[] = [];

function render(): void {
  cards = state.recipe.steps.map((step, index) => stepCard(step, index));
  stepList.replaceChildren(...cards.map((c) => c.card));
  recipePane.replaceChildren(
    h("h2", {}, "Recipe"),
    cards.length ? stepList : h("p", { class: "hint" }, "Add an operation from the list, or drag it here."),
  );
  renderStatus();
}

function stepCard(step: Step, index: number): StepCard {
  const op = operation(step.op);
  const badge = h("span", { class: "badge" });
  const status = h("div", { class: "status" });
  const form = op ? buildForm(op, step, index) : null;
  const button = (label: string, title: string, action: () => void) =>
    h(
      "button",
      {
        title,
        onClick: (e: Event) => {
          e.stopPropagation();
          action();
        },
      },
      label,
    );
  const card = h(
    "li",
    { class: step.disabled ? "step disabled" : "step" },
    h(
      "div",
      {
        class: "step-head",
        title: "Click to show the output of this step. Drag to move it.",
        draggable: "true",
        onClick: () => select(index),
        onDragstart: (e: DragEvent) => {
          e.dataTransfer?.setData("text/x-step", String(index));
          card.classList.add("dragging");
        },
        onDragend: () => card.classList.remove("dragging"),
      },
      h("span", { class: "step-number" }, String(index + 1)),
      h("span", { class: "op-title" }, op?.title ?? step.op),
      h("code", {}, step.op),
      badge,
      h("span", { class: "spacer" }),
      step.disabled
        ? button("Enable", "Enable this step", () => toggleStep(index))
        : button("Disable", "Disable this step: every runtime skips it", () => toggleStep(index)),
      button("×", "Remove step", () => removeStep(index)),
    ),
    form,
    status,
  );
  return { card, form, status, badge };
}

function buildForm(op: Operation, step: Step, index: number): HTMLElement {
  return argumentForm(op, step.args, {
    fieldsFor: (argument) => fieldsBefore(index, argument),
    allFields: fieldsBefore(index),
    onChange: (name, value, rebuildForm) => setArgument(index, name, value, rebuildForm),
  });
}

/** Updates what each card shows after a run: field chips, errors, failure counts and pickers. */
function renderStatus(): void {
  const shown = shownStep();
  cards.forEach((card, index) => {
    const view = state.views[index];
    const step = state.recipe.steps[index];
    const op = step ? operation(step.op) : undefined;
    card.card.classList.toggle("selected", index === shown);
    card.card.classList.toggle("invalid", !!view?.error);
    // Rebuild the form so field pickers offer the current fields, unless someone is typing in it.
    if (op && card.form && !card.form.contains(document.activeElement)) {
      const form = buildForm(op, step, index);
      card.form.replaceWith(form);
      card.form = form;
    }
    const failed = view?.failures.length ?? 0;
    card.badge.className = failed > 0 ? "badge failures" : "badge";
    card.badge.textContent = failed > 0 ? `${failed} failed` : "";
    card.status.replaceChildren(...(view ? statusView(view) : []));
  });
}

function statusView(view: StepView): Node[] {
  if (view.disabled) return [h("p", { class: "hint" }, "Disabled: every runtime skips this step.")];
  if (view.error) return [h("p", { class: "message error" }, view.error.message)];
  const notRun = view.notRun ? [h("p", { class: "hint" }, "Not run: an earlier step has no output.")] : [];
  if (!view.outputFields) return notRun;
  const changes = new Map(view.changes.map((c) => [c.index, c]));
  const chips = view.outputFields.map((field, index) => {
    const change = changes.get(index);
    const title = !change
      ? undefined
      : change.kind === "renamed"
        ? `renamed from ${change.from}`
        : `type changed from ${typeLabel(view.inputFields![index])}`;
    return h("span", { class: `chip field-chip${change ? " changed" : ""}`, title }, `${field.name}: ${typeLabel(field)}`);
  });
  return [...notRun, h("div", { class: "chips" }, chips)];
}

/** The index a dragged step or operation would be dropped before. */
function dropTarget(e: DragEvent): number {
  const index = cards.findIndex((c) => {
    const box = c.card.getBoundingClientRect();
    return e.clientY < box.top + box.height / 2;
  });
  return index < 0 ? cards.length : index;
}

recipePane.addEventListener("dragover", (e) => {
  const types = e.dataTransfer?.types ?? [];
  if (!types.includes("text/x-operation") && !types.includes("text/x-step")) return;
  e.preventDefault();
  const target = dropTarget(e);
  cards.forEach((c, i) => c.card.classList.toggle("drop-before", i === target));
});
recipePane.addEventListener("dragleave", () => cards.forEach((c) => c.card.classList.remove("drop-before")));
recipePane.addEventListener("drop", (e) => {
  cards.forEach((c) => c.card.classList.remove("drop-before"));
  const target = dropTarget(e);
  const stepIndex = e.dataTransfer?.getData("text/x-step");
  if (stepIndex) {
    e.preventDefault();
    moveStep(Number(stepIndex), target);
    return;
  }
  const op = operation(e.dataTransfer?.getData("text/x-operation") ?? "");
  if (!op) return;
  e.preventDefault();
  addStep(op, target);
});

subscribe("recipe", render);
subscribe("views", renderStatus);
subscribe("selection", renderStatus);
render();

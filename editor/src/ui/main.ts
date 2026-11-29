// The editor: operation list, recipe, input and output, in CyberChef's layout.

import "./styles.css";

import type { StepView } from "../editor/checker";
import { type Operation, catalogueReference, operation, operations } from "../runtime/catalogue";
import type { Recipe, Step } from "../runtime/recipe";
import type { Cell, Field, Table, Value } from "../runtime/value";
import { loadRecipeFile, writeRecipeFile } from "../editor/recipeFile";
import { RecipeError } from "../runtime/errors";
import exampleInput from "../../../conformance/recipes/whitepaper-example/input.csv?raw";
import exampleRecipe from "../../../conformance/recipes/whitepaper-example/recipe.yaml?raw";
import { h } from "./dom";
import { type Args, argumentForm, completeArgs, typeLabel } from "./forms";
import type { WorkerRequest, WorkerResponse } from "./protocol";

const EXAMPLE_CSV = `id,full_name,sex,dob,is_member
1,Ana Silva,F,1990-04-12,1
2,Ben Okoro,M,1985-11-03,0
3,Chris Lee,,2001-07-30,1
`;

/** The output pane shows at most this many rows. */
const MAX_ROWS_SHOWN = 500;

interface State {
  recipe: Recipe;
  input: Uint8Array;
  views: StepView[];
  /** The step whose output is shown, or null for the last step. */
  selected: number | null;
}

const state: State = {
  recipe: { name: "untitled", catalogue: catalogueReference, steps: [] },
  input: new TextEncoder().encode(EXAMPLE_CSV),
  views: [],
  selected: null,
};

// ---- Running ----

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
let latestRequest = 0;

worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
  if (event.data.id !== latestRequest) return; // An older run finished after a newer one started.
  state.views = event.data.views;
  renderStepStatus();
  renderOutput();
};

function run(): void {
  latestRequest += 1;
  const request: WorkerRequest = { id: latestRequest, recipe: state.recipe, input: state.input };
  worker.postMessage(request);
}

/** The fields before a step, as the last run saw them. */
function fieldsBefore(index: number, argument?: string): Field[] {
  const view = state.views[index];
  if (!view) return [];
  return argument ? (view.pickerFields[argument] ?? []) : (view.inputFields ?? []);
}

// ---- Recipe changes ----

function changed(): void {
  renderRecipe();
  run();
}

function addStep(op: Operation, at = state.recipe.steps.length): void {
  // A new step sees the fields after the step before it.
  const before = state.views[at - 1]?.outputFields ?? [];
  const args = completeArgs(op, {}, (argument) => {
    const types = op.arguments.properties[argument]?.["x-ui"]?.fieldTypes;
    return before.filter((f) => !types || types.includes(f.type));
  });
  state.recipe.steps.splice(at, 0, { op: op.reference, args, disabled: false });
  state.selected = null;
  changed();
}

function removeStep(index: number): void {
  state.recipe.steps.splice(index, 1);
  state.selected = null;
  changed();
}

function moveStep(from: number, to: number): void {
  const [step] = state.recipe.steps.splice(from, 1);
  state.recipe.steps.splice(from < to ? to - 1 : to, 0, step);
  state.selected = null;
  changed();
}

function setArgument(index: number, name: string, value: unknown, structural: boolean): void {
  const step = state.recipe.steps[index];
  const op = operation(step.op);
  const args: Args = { ...step.args, [name]: value };
  if (value === undefined) delete args[name];
  step.args = op ? completeArgs(op, args, (argument) => fieldsBefore(index, argument)) : args;
  if (structural) renderRecipe();
  run();
}

function toggleStep(index: number): void {
  const step = state.recipe.steps[index];
  step.disabled = !step.disabled;
  changed();
}

function select(index: number): void {
  state.selected = state.selected === index ? null : index;
  renderStepStatus();
  renderOutput();
}

// ---- Recipe files ----

const recipeMessage = h("span", { class: "recipe-message" });
const nameInput = h("input", {
  type: "text",
  value: state.recipe.name,
  spellcheck: "false",
  onInput: () => {
    state.recipe.name = nameInput.value;
  },
});

async function openRecipeFile(file: File): Promise<void> {
  try {
    state.recipe = loadRecipeFile(await file.text());
  } catch (error) {
    if (!(error instanceof RecipeError)) throw error;
    recipeMessage.textContent = `${file.name} cannot be opened: ${error.message}`;
    recipeMessage.className = "recipe-message error";
    return;
  }
  recipeMessage.textContent = `Opened ${file.name}`;
  recipeMessage.className = "recipe-message";
  nameInput.value = state.recipe.name;
  state.selected = null;
  changed();
}

function loadExample(): void {
  state.recipe = loadRecipeFile(exampleRecipe);
  state.input = new TextEncoder().encode(exampleInput);
  inputText.value = exampleInput;
  inputNote.textContent = `${state.input.length} bytes`;
  nameInput.value = state.recipe.name;
  state.selected = null;
  recipeMessage.textContent = "Opened the example from the whitepaper";
  recipeMessage.className = "recipe-message";
  changed();
}

function saveRecipeFile(): void {
  const blob = new Blob([writeRecipeFile(state.recipe)], { type: "text/yaml" });
  const link = h("a", { href: URL.createObjectURL(blob), download: `${state.recipe.name || "recipe"}.yaml` });
  link.click();
  URL.revokeObjectURL(link.href);
  recipeMessage.textContent = `Saved ${link.download}`;
  recipeMessage.className = "recipe-message";
}

// ---- Layout ----

const operationsPane = h("section", { class: "pane operations" });
const recipePane = h("section", { class: "pane recipe" });
const inputPane = h("section", { class: "pane input" });
const outputPane = h("section", { class: "pane output" });

document.getElementById("app")!.append(
  h(
    "header",
    { class: "bar" },
    h("h1", {}, "Recipe editor"),
    h("span", { class: "catalogue" }, `catalogue ${catalogueReference}`),
    recipeMessage,
    h("label", { class: "name" }, "Recipe name", nameInput),
    h(
      "label",
      { class: "button" },
      "Open recipe…",
      h("input", {
        type: "file",
        accept: ".yaml,.yml,.json,text/yaml,application/json",
        hidden: true,
        onChange: (e: Event) => {
          const input = e.target as HTMLInputElement;
          const file = input.files?.[0];
          if (file) void openRecipeFile(file);
          input.value = "";
        },
      }),
    ),
    h("button", { class: "button", onClick: saveRecipeFile }, "Save recipe"),
    h("button", { class: "button", onClick: loadExample }, "Load example"),
  ),
  h("main", { class: "panes" }, operationsPane, recipePane, h("div", { class: "io" }, inputPane, outputPane)),
);

function renderOperations(): void {
  operationsPane.replaceChildren(
    h("h2", {}, "Operations"),
    h(
      "ul",
      { class: "op-list" },
      operations.map((op) =>
        h(
          "li",
          {
            class: "op",
            title: op.description,
            draggable: "true",
            onDragstart: (e: DragEvent) => e.dataTransfer?.setData("text/x-operation", op.reference),
            onDblclick: () => addStep(op),
          },
          h("span", { class: "op-title" }, op.title),
          h("code", {}, op.reference),
          h("button", { class: "add", title: "Add to recipe", onClick: () => addStep(op) }, "+"),
        ),
      ),
    ),
  );
}

// ---- Recipe pane ----

interface StepParts {
  card: HTMLLIElement;
  form: HTMLElement | null;
  status: HTMLElement;
  badge: HTMLElement;
}

let stepParts: StepParts[] = [];
const stepList = h("ol", { class: "steps" });

function renderRecipe(): void {
  stepParts = state.recipe.steps.map((step, index) => stepCard(step, index));
  stepList.replaceChildren(...stepParts.map((p) => p.card));
  recipePane.replaceChildren(
    h("h2", {}, "Recipe"),
    stepParts.length ? stepList : h("p", { class: "hint" }, "Add an operation from the list, or drag it here."),
  );
  renderStepStatus();
}

function stepCard(step: Step, index: number): StepParts {
  const op = operation(step.op);
  const badge = h("span", { class: "badge" });
  const status = h("div", { class: "status" });
  const form = op ? buildForm(op, step, index) : null;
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
      h(
        "button",
        {
          class: "toggle",
          title: step.disabled ? "Enable this step" : "Disable this step: every runtime skips it",
          onClick: (e: Event) => {
            e.stopPropagation();
            toggleStep(index);
          },
        },
        step.disabled ? "Enable" : "Disable",
      ),
      h(
        "button",
        {
          class: "remove",
          title: "Remove step",
          onClick: (e: Event) => {
            e.stopPropagation();
            removeStep(index);
          },
        },
        "×",
      ),
    ),
    form,
    status,
  );
  card.dataset.index = String(index);
  return { card, form, status, badge };
}

function buildForm(op: Operation, step: Step, index: number): HTMLElement {
  return argumentForm(op, step.args, {
    fieldsFor: (argument) => fieldsBefore(index, argument),
    allFields: fieldsBefore(index),
    onChange: (name, value, structural) => setArgument(index, name, value, structural),
  });
}

/** Updates what each step card shows after a run: field chips, errors, failure counts and pickers. */
function renderStepStatus(): void {
  const shown = shownStep();
  stepParts.forEach((parts, index) => {
    const view = state.views[index];
    const step = state.recipe.steps[index];
    const op = operation(step?.op ?? "");
    parts.card.classList.toggle("selected", index === shown);
    parts.card.classList.toggle("invalid", !!view?.error);
    // Rebuild the form so field pickers offer the current fields, unless someone is typing in it.
    if (op && step && parts.form && !parts.form.contains(document.activeElement)) {
      const form = buildForm(op, step, index);
      parts.form.replaceWith(form);
      parts.form = form;
    }
    parts.badge.className = "badge";
    parts.badge.textContent = "";
    if (view && view.failures.length > 0) {
      parts.badge.classList.add("failures");
      parts.badge.textContent = `${view.failures.length} failed`;
    }
    parts.status.replaceChildren(...(view ? statusView(view) : []));
  });
}

function statusView(view: StepView): Node[] {
  if (view.disabled) return [h("p", { class: "hint" }, "Disabled: every runtime skips this step.")];
  if (view.error) return [h("p", { class: "message error" }, view.error.message)];
  const notRun = view.notRun ? h("p", { class: "hint" }, "Not run: an earlier step has no output.") : null;
  if (!view.outputFields) return notRun ? [notRun] : [];
  const changedAt = new Map(view.changes.map((c) => [c.index, c]));
  return [
    ...(notRun ? [notRun] : []),
    h(
      "div",
      { class: "chips" },
      view.outputFields.map((field, index) => {
        const change = changedAt.get(index);
        const title = change
          ? change.kind === "renamed"
            ? `renamed from ${change.from}`
            : `type changed from ${typeLabel(view.inputFields![index])}`
          : undefined;
        return h(
          "span",
          { class: `chip field-chip${change ? " changed" : ""}`, title },
          `${field.name}: ${typeLabel(field)}`,
        );
      }),
    ),
  ];
}

recipePane.addEventListener("dragover", (e) => {
  const types = e.dataTransfer?.types ?? [];
  if (!types.includes("text/x-operation") && !types.includes("text/x-step")) return;
  e.preventDefault();
  const target = dropTarget(e);
  stepParts.forEach((p, i) => p.card.classList.toggle("drop-before", i === target));
});
recipePane.addEventListener("dragleave", () => stepParts.forEach((p) => p.card.classList.remove("drop-before")));
recipePane.addEventListener("drop", (e) => {
  stepParts.forEach((p) => p.card.classList.remove("drop-before"));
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

/** The index a dragged item would be dropped before. */
function dropTarget(e: DragEvent): number {
  const index = stepParts.findIndex((p) => {
    const box = p.card.getBoundingClientRect();
    return e.clientY < box.top + box.height / 2;
  });
  return index < 0 ? stepParts.length : index;
}

// ---- Input ----

const inputNote = h("span", { class: "note" }, `${state.input.length} bytes`);
const inputText = h("textarea", {
  class: "input-text",
  spellcheck: "false",
  value: EXAMPLE_CSV,
  onInput: () => {
    state.input = new TextEncoder().encode(inputText.value);
    inputNote.textContent = `${state.input.length} bytes`;
    run();
  },
});

async function loadInputFile(file: File): Promise<void> {
  state.input = new Uint8Array(await file.arrayBuffer());
  inputText.value = new TextDecoder().decode(state.input);
  inputNote.textContent = `${file.name}, ${state.input.length} bytes`;
  run();
}

inputPane.append(
  h(
    "div",
    { class: "pane-head" },
    h("h2", {}, "Input"),
    inputNote,
    h(
      "label",
      { class: "button" },
      "Open CSV…",
      h("input", {
        type: "file",
        accept: ".csv,text/csv,text/plain",
        hidden: true,
        onChange: (e: Event) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (file) void loadInputFile(file);
        },
      }),
    ),
  ),
  inputText,
);
inputPane.addEventListener("dragover", (e) => {
  if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
});
inputPane.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  e.preventDefault();
  void loadInputFile(file);
});

// ---- Output ----

/** The index of the step whose output is shown. */
function shownStep(): number {
  return state.selected ?? state.views.length - 1;
}

function renderOutput(): void {
  const index = shownStep();
  const view = state.views[index];
  const title = view ? `Output after step ${view.step}` : "Output";
  const body: Node[] = [];
  if (!view) {
    body.push(h("p", { class: "hint" }, "The recipe has no steps, so the output is the input."));
  } else if (view.error) {
    body.push(h("p", { class: "message error" }, `Step ${view.step}: ${view.error.message}`));
  } else if (view.notRun) {
    body.push(h("p", { class: "hint" }, `Step ${view.step} did not run, because an earlier step has no output.`));
  } else if (view.value) {
    body.push(...valueView(view.value, view.failedCells));
  }
  outputPane.replaceChildren(h("div", { class: "pane-head" }, h("h2", {}, title)), ...body);
}

function valueView(value: Value, failedCells: [number, number][]): Node[] {
  if (value.kind === "bytes") {
    return [h("p", { class: "hint" }, `bytes, ${value.bytes.length} long. Add Read CSV to see a table.`)];
  }
  return [tableView(value.table, new Set(failedCells.map(([row, col]) => `${row}:${col}`)))];
}

function tableView(table: Table, failed: Set<string>): HTMLElement {
  const shown = table.rows.slice(0, MAX_ROWS_SHOWN);
  const count =
    table.rows.length > shown.length
      ? `${table.rows.length} rows (first ${MAX_ROWS_SHOWN} shown)`
      : `${table.rows.length} rows`;
  return h(
    "div",
    { class: "table-wrap" },
    h("p", { class: "note" }, `${count}, ${table.fields.length} fields`),
    h(
      "table",
      { class: "data" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { class: "row-number" }, "#"),
          table.fields.map((f) =>
            h("th", { class: `type-${f.type}` }, h("span", {}, f.name), h("span", { class: "chip" }, typeLabel(f))),
          ),
        ),
      ),
      h(
        "tbody",
        {},
        shown.map((row, r) =>
          h(
            "tr",
            {},
            h("td", { class: "row-number" }, String(r + 1)),
            row.map((cell, c) => cellView(table.fields[c], cell, failed.has(`${r + 1}:${c}`))),
          ),
        ),
      ),
    ),
  );
}

function cellView(field: Field, cell: Cell, failed: boolean): HTMLElement {
  const classes = [`type-${field.type}`];
  if (failed) classes.push("failed");
  if (cell === null) {
    classes.push("null");
    return h("td", { class: classes.join(" "), title: failed ? "conversion failure" : "null" }, "null");
  }
  if (cell === "") {
    classes.push("empty");
    return h("td", { class: classes.join(" "), title: "empty string" }, "");
  }
  return h("td", { class: classes.join(" ") }, String(cell));
}

// ---- Start ----

state.recipe.steps.push({
  op: "csv.read@1",
  args: completeArgs(operation("csv.read@1")!, {}, () => []),
  disabled: false,
});
renderOperations();
renderRecipe();
renderOutput();
run();

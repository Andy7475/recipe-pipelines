// The editor: operation list, recipe, input and output, in CyberChef's layout.

import "./styles.css";

import { type Operation, catalogueReference, operation, operations } from "../runtime/catalogue";
import type { Recipe, Step } from "../runtime/recipe";
import type { Cell, Field, Table, Value } from "../runtime/value";
import { h } from "./dom";
import { type Args, argumentForm, completeArgs, typeLabel } from "./forms";
import type { RunView, WorkerResponse } from "./protocol";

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
  view: RunView | null;
}

const state: State = {
  recipe: { name: "untitled", catalogue: catalogueReference, steps: [] },
  input: new TextEncoder().encode(EXAMPLE_CSV),
  view: null,
};

// ---- Running ----

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
let latestRequest = 0;

worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
  if (event.data.id !== latestRequest) return; // An older run finished after a newer one started.
  state.view = event.data.view;
  renderOutput();
};

function run(): void {
  latestRequest += 1;
  worker.postMessage({ id: latestRequest, recipe: state.recipe, input: state.input });
}

// ---- Recipe changes ----

function addStep(op: Operation): void {
  const step: Step = { op: op.reference, args: {}, disabled: false };
  step.args = completeArgs(op, {}, () => []);
  state.recipe.steps.push(step);
  renderRecipe();
  run();
}

function removeStep(index: number): void {
  state.recipe.steps.splice(index, 1);
  renderRecipe();
  run();
}

function setArgument(index: number, name: string, value: unknown, structural: boolean): void {
  const step = state.recipe.steps[index];
  const op = operation(step.op);
  const args: Args = { ...step.args, [name]: value };
  if (value === undefined) delete args[name];
  step.args = op ? completeArgs(op, args, () => []) : args;
  if (structural) renderRecipe();
  run();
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

function renderRecipe(): void {
  const steps = state.recipe.steps.map((step, index) => {
    const op = operation(step.op);
    return h(
      "li",
      { class: "step" },
      h(
        "div",
        { class: "step-head" },
        h("span", { class: "step-number" }, String(index + 1)),
        h("span", { class: "op-title" }, op?.title ?? step.op),
        h("code", {}, step.op),
        h("button", { class: "remove", title: "Remove step", onClick: () => removeStep(index) }, "×"),
      ),
      op
        ? argumentForm(op, step.args, {
            fieldsFor: () => [],
            allFields: [],
            onChange: (name, value, structural) => setArgument(index, name, value, structural),
          })
        : h("p", { class: "message error" }, `operation ${step.op} is not in the catalogue`),
    );
  });
  recipePane.replaceChildren(
    h("h2", {}, "Recipe"),
    steps.length
      ? h("ol", { class: "steps" }, steps)
      : h("p", { class: "hint" }, "Add an operation from the list, or drag it here."),
  );
}

recipePane.addEventListener("dragover", (e) => {
  if (e.dataTransfer?.types.includes("text/x-operation")) e.preventDefault();
});
recipePane.addEventListener("drop", (e) => {
  const reference = e.dataTransfer?.getData("text/x-operation");
  const op = reference ? operation(reference) : undefined;
  if (!op) return;
  e.preventDefault();
  addStep(op);
});

// ---- Input ----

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
const inputNote = h("span", { class: "note" }, `${state.input.length} bytes`);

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

function renderOutput(): void {
  const view = state.view;
  const body: Node[] = [];
  if (view?.kind === "stepFailed") {
    body.push(h("p", { class: "message error" }, `Step ${view.error.step}: ${view.error.message}`));
  } else if (view?.kind === "done") {
    body.push(...valueView(view.value));
  }
  outputPane.replaceChildren(h("div", { class: "pane-head" }, h("h2", {}, "Output")), ...body);
}

function valueView(value: Value): Node[] {
  if (value.kind === "bytes") {
    return [h("p", { class: "hint" }, `bytes, ${value.bytes.length} long. Add Read CSV to see a table.`)];
  }
  return [tableView(value.table)];
}

function tableView(table: Table): HTMLElement {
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
          table.fields.map((f) =>
            h("th", { class: `type-${f.type}` }, h("span", {}, f.name), h("span", { class: "chip" }, typeLabel(f))),
          ),
        ),
      ),
      h(
        "tbody",
        {},
        shown.map((row) => h("tr", {}, row.map((cell, i) => cellView(table.fields[i], cell)))),
      ),
    ),
  );
}

function cellView(field: Field, cell: Cell): HTMLElement {
  if (cell === null) return h("td", { class: "null" }, "null");
  if (cell === "" && field.type === "string") return h("td", { class: "empty", title: "empty string" }, "");
  return h("td", { class: `type-${field.type}` }, String(cell));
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

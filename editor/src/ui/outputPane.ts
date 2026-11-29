// The output pane: the table (or bytes, or error) after the selected step, or after the last step.

import type { FailedCell } from "../editor/checker";
import type { Cell, Field, Table, Value } from "../runtime/value";
import { h } from "./dom";
import { typeLabel } from "./forms";
import { shownStep, state, subscribe } from "./state";

/** The output pane shows at most this many rows. */
const MAX_ROWS_SHOWN = 500;

export const outputPane = h("section", { class: "pane output" });

function render(): void {
  const view = state.views[shownStep()];
  const title = view ? `Output after step ${view.step}` : "Output";
  const body: Node[] = [];
  if (!view) {
    body.push(h("p", { class: "hint" }, "The recipe has no steps, so the output is the input."));
  } else if (view.error) {
    body.push(h("p", { class: "message error" }, `Step ${view.step}: ${view.error.message}`));
  } else if (view.notRun) {
    body.push(h("p", { class: "hint" }, `Step ${view.step} did not run, because an earlier step has no output.`));
  } else if (view.value) {
    body.push(valueView(view.value, view.failedCells));
  }
  outputPane.replaceChildren(h("div", { class: "pane-head" }, h("h2", {}, title)), ...body);
}

function valueView(value: Value, failedCells: FailedCell[]): Node {
  if (value.kind === "bytes") {
    return h("p", { class: "hint" }, `bytes, ${value.bytes.length} long. Add Read CSV to see a table.`);
  }
  return tableView(value.table, new Set(failedCells.map((c) => `${c.row}:${c.index}`)));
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

subscribe("views", render);
subscribe("selection", render);
subscribe("recipe", render);
render();

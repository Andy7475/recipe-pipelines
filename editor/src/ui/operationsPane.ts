// The operation list: every operation in the catalogue. Click +, double-click, or drag into the recipe.

import { operations } from "../runtime/catalogue";
import { h } from "./dom";
import { addStep } from "./state";

export const operationsPane = h(
  "section",
  { class: "pane operations" },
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

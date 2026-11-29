// The editor: operation list, recipe, input and output, in CyberChef's layout.

import "./styles.css";

import { operation } from "../runtime/catalogue";
import { h } from "./dom";
import { header } from "./header";
import { inputPane } from "./inputPane";
import { operationsPane } from "./operationsPane";
import { outputPane } from "./outputPane";
import { recipePane } from "./recipePane";
import { addStep } from "./state";

document
  .getElementById("app")!
  .append(
    header,
    h("main", { class: "panes" }, operationsPane, recipePane, h("div", { class: "io" }, inputPane, outputPane)),
  );

// Start with one Read CSV step, so the example input shows as a table.
addStep(operation("csv.read@1")!);

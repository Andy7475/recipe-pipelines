// The editor's state, the changes people make to it, and the runs that follow each change.
//
// Panes read `state` and subscribe to the topics they show. Only the functions here change the state.

import exampleInput from "../../../conformance/recipes/whitepaper-example/input.csv?raw";
import { type StepView, offeredFields } from "../editor/checker";
import { type Operation, catalogueReference, operation } from "../runtime/catalogue";
import type { Recipe } from "../runtime/recipe";
import type { Field } from "../runtime/value";
import { type Args, completeArgs } from "./forms";
import type { WorkerRequest, WorkerResponse } from "./protocol";

export { exampleInput };

interface State {
  recipe: Recipe;
  input: Uint8Array;
  /** Says where the input came from, for example "people.csv, 120 bytes". */
  inputLabel: string;
  views: StepView[];
  /** The step whose output is shown, or null for the last step. */
  selected: number | null;
}

export const state: State = {
  recipe: { name: "untitled", catalogue: catalogueReference, steps: [] },
  input: new TextEncoder().encode(exampleInput),
  inputLabel: "",
  views: [],
  selected: null,
};

// ---- Topics ----

/**
 * recipe: steps were added, removed, moved, or changed in a way that changes their form.
 * views: a run finished. selection: another step's output is shown. input: the input was replaced.
 */
type Topic = "recipe" | "views" | "selection" | "input";

const listeners = new Map<Topic, (() => void)[]>();

export function subscribe(topic: Topic, listener: () => void): void {
  listeners.set(topic, [...(listeners.get(topic) ?? []), listener]);
}

function publish(topic: Topic): void {
  for (const listener of listeners.get(topic) ?? []) listener();
}

// ---- Running ----

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
let latestRequest = 0;

worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
  if (event.data.id !== latestRequest) return; // An older run finished after a newer one started.
  state.views = event.data.views;
  publish("views");
};

export function run(): void {
  latestRequest += 1;
  const request: WorkerRequest = { id: latestRequest, recipe: state.recipe, input: state.input };
  worker.postMessage(request);
}

function recipeChanged(): void {
  state.selected = null;
  publish("recipe");
  run();
}

// ---- Questions the panes ask ----

/** The fields before a step, as the last run saw them; with an argument, the fields its picker offers. */
export function fieldsBefore(index: number, argument?: string): Field[] {
  const view = state.views[index];
  if (!view) return [];
  return argument ? (view.pickerFields[argument] ?? []) : (view.inputFields ?? []);
}

/** The index of the step whose output is shown. */
export function shownStep(): number {
  return state.selected ?? state.views.length - 1;
}

// ---- Changes ----

export function addStep(op: Operation, at = state.recipe.steps.length): void {
  // A new step sees the fields after the step before it.
  const before = state.views[at - 1]?.outputFields ?? [];
  const args = completeArgs(op, {}, (argument) => offeredFields(op, argument, before));
  state.recipe.steps.splice(at, 0, { op: op.reference, args, disabled: false });
  recipeChanged();
}

export function removeStep(index: number): void {
  state.recipe.steps.splice(index, 1);
  recipeChanged();
}

export function moveStep(from: number, to: number): void {
  const [step] = state.recipe.steps.splice(from, 1);
  state.recipe.steps.splice(from < to ? to - 1 : to, 0, step);
  recipeChanged();
}

export function toggleStep(index: number): void {
  const step = state.recipe.steps[index];
  step.disabled = !step.disabled;
  recipeChanged();
}

/** `rebuildForm` is true when the change can show or hide other arguments. */
export function setArgument(index: number, name: string, value: unknown, rebuildForm: boolean): void {
  const step = state.recipe.steps[index];
  const op = operation(step.op);
  const args: Args = { ...step.args, [name]: value };
  if (value === undefined) delete args[name];
  step.args = op ? completeArgs(op, args, (argument) => fieldsBefore(index, argument)) : args;
  if (rebuildForm) publish("recipe");
  run();
}

export function replaceRecipe(recipe: Recipe): void {
  state.recipe = recipe;
  recipeChanged();
}

export function setRecipeName(name: string): void {
  state.recipe.name = name;
}

export function select(index: number): void {
  state.selected = state.selected === index ? null : index;
  publish("selection");
}

/** `fromInputText` is true when the input pane's own text box made the change, so it is not redrawn. */
export function setInput(bytes: Uint8Array, label: string, fromInputText = false): void {
  state.input = bytes;
  state.inputLabel = label;
  if (!fromInputText) publish("input");
  run();
}

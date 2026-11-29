// The editor's recipe checker: what the editor shows next to each step.

import { describe, expect, it } from "vitest";

import { checkRecipe } from "../src/editor/checker";
import type { Recipe, Step } from "../src/runtime/recipe";
import type { Field } from "../src/runtime/value";

const people = new TextEncoder().encode("id,full_name,sex\n1,Ana Silva,F\n2,Ben Okoro,M\n");

const read: Step = { op: "csv.read@1", args: { delimiter: ",", headerRow: true }, disabled: false };
const rename = (field: string, newName: string): Step => ({
  op: "field.rename@1",
  args: { field, newName },
  disabled: false,
});
const recipe = (...steps: Step[]): Recipe => ({ name: "test", catalogue: "core@0.1", steps });
const names = (fields: Field[] | null) => fields?.map((f) => `${f.name}:${f.type}`) ?? null;

describe("checkRecipe", () => {
  it("gives the schema after each step", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name")), people);
    expect(names(views[0].outputFields)).toEqual(["id:string", "full_name:string", "sex:string"]);
    expect(names(views[1].outputFields)).toEqual(["id:string", "name:string", "sex:string"]);
  });

  it("offers a field argument the fields that exist before the step", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name"), rename("sex", "gender")), people);
    expect(names(views[1].pickerFields.field)).toEqual(["id:string", "full_name:string", "sex:string"]);
    expect(names(views[2].pickerFields.field)).toEqual(["id:string", "name:string", "sex:string"]);
  });

  it("marks a renamed field, by position", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name")), people);
    expect(views[0].changes).toEqual([]);
    expect(views[1].changes).toEqual([{ index: 1, kind: "renamed", from: "full_name" }]);
  });

  it("names the step after which a field no longer exists", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name"), rename("full_name", "given")), people);
    expect(views[1].error).toBeNull();
    expect(views[2].error).toMatchObject({
      code: "fieldNotFound",
      step: 3,
      field: "full_name",
      message: "field full_name does not exist after step 2",
    });
  });

  it("gives the table after each step", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "name")), people);
    const value = views[1].value;
    expect(value?.kind === "table" && value.table.rows).toEqual([
      ["1", "Ana Silva", "F"],
      ["2", "Ben Okoro", "M"],
    ]);
  });

  it("does not run or check the steps after a step whose output is unknown", () => {
    const views = checkRecipe(recipe(read, rename("full_name", "sex"), rename("id", "person_id")), people);
    expect(views[1].error).toMatchObject({ code: "fieldExists", step: 2, field: "sex" });
    expect(views[2]).toMatchObject({ notRun: true, error: null, value: null, outputFields: null });
  });

  it("reports a step that needs a table but gets bytes", () => {
    const views = checkRecipe(recipe(rename("a", "b")), people);
    expect(views[0].error).toMatchObject({ code: "valueTypeMismatch", step: 1 });
  });
});

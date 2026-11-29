// Step errors and recipe errors. See conformance/README.md for the codes.

/** A step that cannot produce output. The run stops at that step. */
export class StepError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly row?: number,
    readonly field?: string,
  ) {
    super(message);
  }

  static argumentInvalid(message: string): StepError {
    return new StepError("argumentInvalid", message);
  }

  static fieldNotFound(field: string): StepError {
    return new StepError("fieldNotFound", `field ${field} does not exist`, undefined, field);
  }
}

/** A recipe file that cannot be read as a recipe. No step runs. */
export class RecipeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }

  static invalid(message: string): RecipeError {
    return new RecipeError("recipeInvalid", message);
  }
}

/** The plain JSON form of an error. `step` is left out when there is no recipe. */
export interface ErrorJson {
  code: string;
  step?: number;
  row?: number;
  field?: string;
  message: string;
}

export function stepErrorJson(error: StepError, step?: number): ErrorJson {
  const out: ErrorJson = { code: error.code } as ErrorJson;
  if (step !== undefined) out.step = step;
  if (error.row !== undefined) out.row = error.row;
  if (error.field !== undefined) out.field = error.field;
  out.message = error.message;
  return out;
}

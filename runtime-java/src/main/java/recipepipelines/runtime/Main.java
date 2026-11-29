package recipepipelines.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * {@code recipe run <recipe-file> <csv-file>}: runs a recipe file and writes the run output JSON to
 * stdout, exactly as the Rust program does.
 *
 * <p>Exit codes: 0 on success, 1 on a step error, 2 on a recipe error or bad usage.
 */
public final class Main {

  static final String USAGE = "usage: recipe run <recipe-file> <csv-file>";

  private Main() {}

  public static void main(String[] args) {
    System.exit(run(args, System.out, System.err));
  }

  /** Runs the command and returns its exit code. */
  static int run(String[] args, PrintStream out, PrintStream err) {
    if (args.length != 3) {
      err.println(USAGE);
      return 2;
    }
    if (!args[0].equals("run")) {
      err.println("unknown command " + args[0] + "\n" + USAGE);
      return 2;
    }
    String recipe;
    byte[] input;
    try {
      recipe = Files.readString(Path.of(args[1]), StandardCharsets.UTF_8);
    } catch (IOException e) {
      err.println("cannot read recipe file " + args[1] + ": " + e.getMessage());
      return 2;
    }
    try {
      input = Files.readAllBytes(Path.of(args[2]));
    } catch (IOException e) {
      err.println("cannot read input file " + args[2] + ": " + e.getMessage());
      return 2;
    }
    try (RecipeRuntime runtime = new RecipeRuntime()) {
      String output = runtime.runRecipe(recipe, input);
      out.println(output);
      return exitCode(output);
    }
  }

  /** 0 when the run finished, 1 for a step error (it names a step), 2 for a recipe error. */
  static int exitCode(String runOutput) {
    try {
      JsonNode error = new ObjectMapper().readTree(runOutput).get("error");
      if (error == null) {
        return 0;
      }
      return error.has("step") ? 1 : 2;
    } catch (IOException e) {
      throw new IllegalStateException("the runtime wrote output that is not JSON", e);
    }
  }
}

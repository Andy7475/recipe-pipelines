package recipepipelines.runtime;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.dylibso.chicory.runtime.ExportFunction;
import com.dylibso.chicory.runtime.ImportValues;
import com.dylibso.chicory.runtime.Instance;
import com.dylibso.chicory.simd.SimdInterpreterMachine;
import com.dylibso.chicory.wasi.WasiOptions;
import com.dylibso.chicory.wasi.WasiPreview1;
import com.dylibso.chicory.wasm.Parser;
import com.dylibso.chicory.wasm.WasmModule;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;

/**
 * Runs recipes in the JVM with the Rust runtime compiled to WebAssembly (ADR 0004).
 *
 * <p>The operations are not written again in Java. Chicory, a WebAssembly engine written in Java,
 * runs the same code as the Rust command-line program. Text passes through the module's memory as
 * UTF-8 bytes; see runtime-wasm/src/lib.rs for the exported functions.
 *
 * <p>The JVM needs {@code --add-modules jdk.incubator.vector}, because the module uses WebAssembly
 * SIMD instructions and Chicory runs them with the JDK Vector API.
 *
 * <p>An instance is not safe to use from several threads at once. Create one per thread.
 */
public final class RecipeRuntime implements AutoCloseable {

  /** The module is read once and shared; each RecipeRuntime has its own instance and memory. */
  private static final WasmModule MODULE = loadModule();

  private final WasiPreview1 wasi;
  private final Instance instance;
  private final ExportFunction alloc;
  private final ExportFunction dealloc;
  private final ExportFunction runRecipe;
  private final ExportFunction runOperationCase;

  public RecipeRuntime() {
    // The module needs a few WASI functions (for example random numbers for hash maps). It reads no
    // files and writes nothing to stdout; panics go to stderr.
    wasi = WasiPreview1.builder()
        .withOptions(WasiOptions.builder().withStderr(System.err).build())
        .build();
    ImportValues imports = ImportValues.builder().addFunction(wasi.toHostFunctions()).build();
    instance = Instance.builder(MODULE)
        .withImportValues(imports)
        // The module uses WebAssembly SIMD instructions, which the default interpreter cannot run.
        .withMachineFactory(SimdInterpreterMachine::new)
        .build();
    alloc = instance.export("alloc");
    dealloc = instance.export("dealloc");
    runRecipe = instance.export("run_recipe");
    runOperationCase = instance.export("run_operation_case");
  }

  private static WasmModule loadModule() {
    try (InputStream wasm = RecipeRuntime.class.getResourceAsStream("/recipe_runtime_wasm.wasm")) {
      if (wasm == null) {
        throw new IllegalStateException("recipe_runtime_wasm.wasm is missing; build with mvn package");
      }
      return Parser.parse(wasm);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** Runs a recipe file on input bytes and returns the run output JSON, as `recipe run` prints it. */
  public String runRecipe(String recipeText, byte[] input) {
    byte[] recipe = recipeText.getBytes(UTF_8);
    int recipePtr = write(recipe);
    int inputPtr = write(input);
    try {
      long result = runRecipe.apply(recipePtr, recipe.length, inputPtr, input.length)[0];
      return readResult(result);
    } finally {
      dealloc.apply(recipePtr, recipe.length);
      dealloc.apply(inputPtr, input.length);
    }
  }

  /**
   * Runs one conformance operation case (its YAML text) and returns
   * {@code {"expected": ..., "actual": ...}}, or {@code {"caseError": ...}} for a bad case file.
   */
  public String runOperationCase(String caseYaml) {
    byte[] testCase = caseYaml.getBytes(UTF_8);
    int casePtr = write(testCase);
    try {
      return readResult(runOperationCase.apply(casePtr, testCase.length)[0]);
    } finally {
      dealloc.apply(casePtr, testCase.length);
    }
  }

  /** Copies bytes into the module's memory and returns where they start. */
  private int write(byte[] bytes) {
    int ptr = (int) alloc.apply(bytes.length)[0];
    instance.memory().write(ptr, bytes);
    return ptr;
  }

  /** Reads a result, packed as (pointer << 32) | length, then frees it in the module. */
  private String readResult(long packed) {
    int ptr = (int) (packed >>> 32);
    int len = (int) packed;
    byte[] bytes = instance.memory().readBytes(ptr, len);
    dealloc.apply(ptr, len);
    return new String(bytes, UTF_8);
  }

  @Override
  public void close() {
    wasi.close();
  }
}

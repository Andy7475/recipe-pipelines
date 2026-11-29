package recipepipelines.runtime;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

/** Runs every case in conformance/ against the WebAssembly module in the JVM. */
class ConformanceTest {

  static final Path CONFORMANCE = Path.of("..", "conformance");
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final RecipeRuntime RUNTIME = new RecipeRuntime();

  @AfterAll
  static void close() {
    RUNTIME.close();
  }

  /** {@code message} is for people to read and is never compared. */
  private static JsonNode withoutMessage(JsonNode output) {
    JsonNode copy = output.deepCopy();
    if (copy.get("error") instanceof ObjectNode error) {
      error.remove("message");
    }
    return copy;
  }

  private static List<Path> sorted(Stream<Path> paths) {
    try (paths) {
      return paths.sorted().toList();
    }
  }

  @TestFactory
  Stream<DynamicTest> operationCases() throws IOException {
    List<Path> files = sorted(Files.list(CONFORMANCE))
        .stream()
        .filter(dir -> Files.isDirectory(dir) && !dir.endsWith("recipes"))
        .flatMap(dir -> {
          try {
            return sorted(Files.list(dir)).stream();
          } catch (IOException e) {
            throw new RuntimeException(e);
          }
        })
        .filter(file -> file.toString().endsWith(".yaml"))
        .toList();
    assertFalse(files.isEmpty(), "no operation cases found");
    return files.stream().map(file -> DynamicTest.dynamicTest(CONFORMANCE.relativize(file).toString(), () -> {
      JsonNode result = JSON.readTree(RUNTIME.runOperationCase(Files.readString(file, UTF_8)));
      assertFalse(result.has("caseError"), () -> "bad case file: " + result.get("caseError"));
      assertEquals(result.get("expected"), withoutMessage(result.get("actual")));
    }));
  }

  @TestFactory
  Stream<DynamicTest> recipeCases() throws IOException {
    List<Path> dirs = sorted(Files.list(CONFORMANCE.resolve("recipes"))).stream().filter(Files::isDirectory).toList();
    assertFalse(dirs.isEmpty(), "no recipe cases found");
    return dirs.stream().map(dir -> DynamicTest.dynamicTest(dir.getFileName().toString(), () -> {
      String recipe = Files.readString(dir.resolve("recipe.yaml"), UTF_8);
      byte[] input = Files.readAllBytes(dir.resolve("input.csv"));
      JsonNode expected = JSON.readTree(Files.readString(dir.resolve("expected.json"), UTF_8));
      JsonNode actual = JSON.readTree(RUNTIME.runRecipe(recipe, input));
      assertEquals(expected, withoutMessage(actual));
    }));
  }
}

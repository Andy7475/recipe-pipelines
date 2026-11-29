package recipepipelines.runtime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/** The command's stdout JSON and exit codes, the same as the Rust program's. */
class MainTest {

  private final ByteArrayOutputStream out = new ByteArrayOutputStream();
  private final ByteArrayOutputStream err = new ByteArrayOutputStream();

  private int run(String... args) {
    return Main.run(args, new PrintStream(out, true, StandardCharsets.UTF_8), new PrintStream(err, true, StandardCharsets.UTF_8));
  }

  private int runCase(String name) {
    Path dir = ConformanceTest.CONFORMANCE.resolve("recipes").resolve(name);
    return run("run", dir.resolve("recipe.yaml").toString(), dir.resolve("input.csv").toString());
  }

  private JsonNode stdoutJson() throws Exception {
    return new ObjectMapper().readTree(out.toString(StandardCharsets.UTF_8));
  }

  @Test
  void successWritesTheRunOutputAndExits0() throws Exception {
    assertEquals(0, runCase("read-csv-only"));
    assertEquals("Ana", stdoutJson().get("rows").get(0).get(1).asText());
  }

  @Test
  void stepErrorWritesTheErrorAndExits1() throws Exception {
    assertEquals(1, runCase("step-error-names-its-step"));
    assertEquals("valueTypeMismatch", stdoutJson().get("error").get("code").asText());
    assertEquals(2, stdoutJson().get("error").get("step").asInt());
  }

  @Test
  void recipeErrorWritesTheErrorAndExits2() throws Exception {
    assertEquals(2, runCase("recipe-version-unsupported"));
    assertEquals("recipeVersionUnsupported", stdoutJson().get("error").get("code").asText());
  }

  @Test
  void missingArgumentsPrintUsageAndExit2() {
    assertEquals(2, run());
    assertTrue(err.toString(StandardCharsets.UTF_8).contains("usage: recipe run"));
    assertEquals(0, out.size());
  }

  @Test
  void unreadableFileIsReportedAndExits2() {
    Path dir = ConformanceTest.CONFORMANCE.resolve("recipes").resolve("read-csv-only");
    assertEquals(2, run("run", dir.resolve("recipe.yaml").toString(), dir.resolve("no-such-file.csv").toString()));
    assertTrue(err.toString(StandardCharsets.UTF_8).contains("no-such-file.csv"));
  }
}

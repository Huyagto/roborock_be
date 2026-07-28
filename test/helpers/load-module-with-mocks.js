import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

export async function loadModuleWithMocks(filePath, mocks, globals = {}) {
  const context = vm.createContext({
    Buffer,
    console,
    process,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  const modules = new Map();
  const mockModules = new Map();

  function createMockModule(specifier) {
    if (mockModules.has(specifier)) return mockModules.get(specifier);

    const exports = mocks[specifier];
    if (!exports) {
      throw new Error(`Missing test mock for ${specifier}`);
    }

    const exportNames = Object.keys(exports);
    const module = new vm.SyntheticModule(
      exportNames,
      function setMockExports() {
        for (const exportName of exportNames) {
          this.setExport(exportName, exports[exportName]);
        }
      },
      { context, identifier: specifier },
    );
    mockModules.set(specifier, module);
    return module;
  }

  async function createSourceModule(absolutePath) {
    const normalizedPath = path.resolve(absolutePath);
    if (modules.has(normalizedPath)) return modules.get(normalizedPath);

    const source = await readFile(normalizedPath, "utf8");
    const module = new vm.SourceTextModule(source, {
      context,
      identifier: normalizedPath,
    });
    modules.set(normalizedPath, module);
    return module;
  }

  const module = await createSourceModule(filePath);
  await module.link(async (specifier, referencingModule) => {
    if (mocks[specifier]) return createMockModule(specifier);
    if (specifier.startsWith(".")) {
      return createSourceModule(
        path.resolve(path.dirname(referencingModule.identifier), specifier),
      );
    }
    throw new Error(`Missing test mock for ${specifier}`);
  });
  await module.evaluate();
  return module.namespace;
}

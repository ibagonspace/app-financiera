// La app iOS comparte la lógica con la web: src/lib/finanzas y src/lib/nucleo
// (en la raíz del repositorio) se empaquetan junto con la app.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const proyecto = __dirname;
const raiz = path.resolve(proyecto, "..");
const config = getDefaultConfig(proyecto);

config.watchFolders = [path.join(raiz, "src", "lib")];
// Las dependencias se buscan solo en las de la app (no en las de la web).
config.resolver.nodeModulesPaths = [path.join(proyecto, "node_modules")];
config.resolver.disableHierarchicalLookup = true;

module.exports = config;

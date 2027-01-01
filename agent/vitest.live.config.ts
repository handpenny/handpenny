import { mergeConfig } from "vitest/config";
import base from "./vitest.config.ts";

/** Tests that spend real testnet money. Run with `npm run test:live`. */
const config = mergeConfig(base, {});
config.test = {
  include: ["packages/*/live/**/*.test.ts"],
  testTimeout: 180_000,
  hookTimeout: 90_000,
};
export default config;

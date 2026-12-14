// 前端尚未安裝自己的 vitest，借用 worker 的（見 package.json 的 test script），因此這裡只能 import Node 內建模組
import { fileURLToPath } from "node:url";

export default {
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { globals: true, include: ["test/**/*.test.ts"] }
};

// 前端尚未安裝自己的 vitest，借用 worker 的（見 package.json 的 test script），因此這裡不能 import 任何套件
export default {
  test: { globals: true, include: ["test/**/*.test.ts"] }
};

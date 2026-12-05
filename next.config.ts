import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 所有頁面都依登入身分動態渲染，不使用 cacheComponents／partialPrefetching：
  // 開啟時讀 cookie 的頁面無法 build，且 Activity 會保留舊畫面的表單狀態。
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

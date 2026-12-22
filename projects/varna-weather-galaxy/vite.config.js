import { defineConfig } from "vite";

export default defineConfig({
  resolve: { dedupe: ["three"] }, // shared/ draws with this folder's copy
  base: "./",
  server: {
    host: "127.0.0.1",
    fs: { allow: ["../.."] }, // shared/ sits outside this folder
  },
});

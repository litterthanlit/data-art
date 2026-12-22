import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    fs: { allow: ["../.."] }, // shared/ sits outside this folder
  },
});

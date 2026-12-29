import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // A chalkboard and a box of chalk
      colors: {
        board: { DEFAULT: "#12302A", deep: "#0C2420", raised: "#1B3F36" },
        rule: "#34594F",
        chalk: "#F1F4EA",
        dust: "#A9BFB5",
        mark: "#F5D565", // main action, progress
        needs: "#9ED0E6", // what a step depends on
        opens: "#ECACCB", // what a step leads to
        fault: "#FFA38C",
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
export default config;

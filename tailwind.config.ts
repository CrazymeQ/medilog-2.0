import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        clinical: {
          deep: "#0B4F4A",
          teal: "#0F766E",
          hover: "#0D655E",
          tint: "#F0FDFA",
          tint2: "#CCFBF1",
          canvas: "#F5F7F8",
        },
      },
    },
  },
  plugins: [],
};

export default config;

import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        campus: {
          ink: "#0F172A",
          slate: "#475569",
          indigo: "#4F46E5",
          violet: "#7C3AED",
          emerald: "#059669",
          amber: "#D97706",
          rose: "#E11D48",
        },
      },
    },
  },
  plugins: [],
};

export default config;

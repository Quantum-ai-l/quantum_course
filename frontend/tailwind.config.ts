import type { Config } from "tailwindcss";

// Токены из ТЗ (часть 3, раздел 4.1) и макетов Figma. Других цветов и отступов нет.
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      white: "#FFFFFF",
      bg: "#FFFFFF",
      surface: "#F5F7FA",
      ink: "#0B1B3F",
      text: "#1F2937",
      muted: "#5B6474",
      line: "#D5DBE5",
      primary: { DEFAULT: "#1D4ED8", hover: "#1E40AF" },
      quantum: "#6D28D9",
      success: "#15803D",
      danger: "#B91C1C",
    },
    spacing: {
      0: "0px",
      px: "1px",
      0.5: "2px",
      1: "4px",
      2: "8px",
      4: "16px",
      6: "24px",
      11: "44px", // высота кнопок и полей (ТЗ, 4.1)
      12: "48px",
      15: "60px",
      24: "96px",
      30: "120px",
      60: "240px",
      90: "360px",
      120: "480px",
      180: "720px",
      240: "960px",
      300: "1200px",
    },
    borderRadius: { none: "0", DEFAULT: "4px" },
    boxShadow: { none: "none" },
    fontFamily: {
      serif: ["var(--font-serif)", "serif"],
      sans: ["var(--font-sans)", "sans-serif"],
      mono: ["var(--font-mono)", "monospace"],
    },
    fontSize: {
      label: ["12px", { lineHeight: "16px", letterSpacing: "0.08em" }],
      code: ["14px", { lineHeight: "22px" }],
      base: ["16px", { lineHeight: "26px" }],
      lesson: ["18px", { lineHeight: "30px" }],
      h4: ["22px", { lineHeight: "30px" }],
      h3: ["28px", { lineHeight: "36px" }],
      h2: ["36px", { lineHeight: "44px" }],
      h1: ["48px", { lineHeight: "56px" }],
    },
    extend: {
      // ширины колонок по сетке golden canon (ТЗ, 4.1)
      maxWidth: { page: "1200px", lesson: "720px", 60: "240px", 90: "360px", 120: "480px" },
      transitionDuration: { DEFAULT: "150ms" },
    },
  },
  plugins: [],
};

export default config;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        surface: {
          0: "var(--surface-0)",
          1: "var(--surface-1)",
          2: "var(--surface-2)",
        },
        border: {
          subtle: "var(--border-subtle)",
          strong: "var(--border-strong)",
        },
        text: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          strong: "var(--accent-strong)",
        },
        level: {
          low: "var(--level-low)",
          "low-fg": "var(--level-low-fg)",
          "low-bg": "var(--level-low-bg)",
          moderate: "var(--level-moderate)",
          "moderate-fg": "var(--level-moderate-fg)",
          "moderate-bg": "var(--level-moderate-bg)",
          high: "var(--level-high)",
          "high-fg": "var(--level-high-fg)",
          "high-bg": "var(--level-high-bg)",
          critical: "var(--level-critical)",
          "critical-fg": "var(--level-critical-fg)",
          "critical-bg": "var(--level-critical-bg)",
        },
      },
      borderRadius: {
        panel: "var(--radius-panel)",
        control: "var(--radius-control)",
      },
      boxShadow: {
        panel: "var(--shadow-panel)",
      },
      fontSize: {
        body: ["0.8125rem", { lineHeight: "1.35" }],
        label: ["0.75rem", { lineHeight: "1.25" }],
      },
    },
  },
  plugins: [],
};

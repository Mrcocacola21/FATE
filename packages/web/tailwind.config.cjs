module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      // The custom cursors (ui/cursors.css) set these variables for a mouse only; elsewhere the
      // utilities stay the system cursors.
      cursor: {
        default: "var(--fate-cursor-default, default)",
        pointer: "var(--fate-cursor-pointer, pointer)",
        text: "var(--fate-cursor-text, text)",
        "not-allowed": "var(--fate-cursor-not-allowed, not-allowed)",
      },
    },
  },
  plugins: [],
};

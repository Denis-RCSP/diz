import { createDiz } from "./lib/app.js";

// Entrypoint TUI do OpenCode V2 (package.json exports "./tui").
export default {
  id: "diz",
  setup(context) {
    const diz = createDiz(context, context.options || {});
    context.keymap.layer(() => ({
      mode: "global",
      priority: 100,
      commands: [
        {
          id: "diz.toggle",
          title: "Diz: falar prompt",
          description: "Grava a fala, compila o prompt estruturado e envia ao OpenCode.",
          group: "Diz",
          palette: true,
          slash: { name: "diz" },
          bind: diz.options.hotkey || "alt+v",
          run: () => diz.toggle(),
        },
        {
          id: "diz.cancel",
          title: "Diz: cancelar gravação",
          description: "Cancela a gravação em andamento do Diz.",
          group: "Diz",
          palette: true,
          slash: { name: "diz-cancel" },
          bind: false,
          run: () => diz.cancel(),
        },
      ],
    }));
    return () => diz.dispose();
  },
};

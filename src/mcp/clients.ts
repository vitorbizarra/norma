/** Um assistente de IA e o jeito mais simples de conectar o Norma a ele. */
export interface Client {
  /** Vai no argumento "mcp-<id>", para o Norma saber quem se conectou. */
  id: string;
  name: string;
  /** O Norma abre a instalação no próprio programa, e a pessoa só confirma. */
  oneClick?: { where: string; confirm: string };
  /** Com `{exe}` e `{arg}` no lugar do executável e do argumento. */
  steps?: string[];
  note?: string;
  snippets?: { label: string; code: (exe: string, arg: string) => string }[];
}

const json = (command: string, arg: string) => JSON.stringify({ mcpServers: { norma: { command, args: [arg] } } }, null, 2);

export const CLIENTS: Client[] = [
  {
    id: "claude",
    name: "Claude",
    oneClick: { where: "claude.com/download", confirm: "O Claude vai abrir e mostrar o Norma. Confirme a instalação e volte aqui." },
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    note: "Funciona no aplicativo do ChatGPT para computador. O site e o celular não alcançam o Norma.",
    steps: [
      "No ChatGPT, abra Configurações, Servidores MCP e clique em Adicionar servidor.",
      "Escolha STDIO e copie os três campos abaixo.",
      "Salve e clique em Reiniciar.",
    ],
    snippets: [
      { label: "Nome", code: () => "norma" },
      { label: "Comando", code: (exe) => exe },
      { label: "Argumento", code: (_, arg) => arg },
    ],
  },
  {
    id: "gemini",
    name: "Gemini",
    note: "O site e o aplicativo do Gemini só aceitam servidores na internet, e o Norma roda só no seu computador. Para usar o Gemini, é preciso o Gemini CLI, que funciona no terminal.",
    steps: ["Com o Gemini CLI instalado, abra o terminal, cole o comando e aperte Enter."],
    snippets: [{ label: "Comando", code: (exe, arg) => `gemini mcp add -s user norma "${exe}" ${arg}` }],
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    note: "Com um modelo que roda no LM Studio, o texto não sai do seu computador.",
    oneClick: { where: "lmstudio.ai/download", confirm: "O LM Studio vai abrir e pedir a sua confirmação. Depois, volte aqui." },
  },
  {
    id: "vscode",
    name: "VS Code",
    oneClick: { where: "code.visualstudio.com", confirm: "O VS Code vai abrir e mostrar o Norma. Confirme a instalação e volte aqui." },
  },
  {
    id: "cursor",
    name: "Cursor",
    oneClick: { where: "cursor.com/download", confirm: "O Cursor vai abrir e mostrar o Norma. Confirme a instalação e volte aqui." },
  },
  {
    id: "other",
    name: "Outro",
    note: "Serve qualquer programa que aceite servidores MCP locais (STDIO).",
    steps: ["Copie a configuração no formato que o seu programa pede e reinicie-o."],
    snippets: [
      { label: "Configuração em JSON, o formato mais comum", code: json },
      { label: "Claude Code, no terminal", code: (exe) => `claude mcp add -s user norma -- "${exe}" mcp-claude-code` },
      { label: "Codex, no terminal", code: (exe) => `codex mcp add norma -- "${exe}" mcp-codex` },
    ],
  },
];

/** Os que não têm botão próprio aparecem como "Outro". */
export const clientOf = (id: string) => CLIENTS.find((c) => c.id === id) ?? CLIENTS[CLIENTS.length - 1];

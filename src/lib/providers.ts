/*
 * Provider presets. Bring your own AI: any API key, any OpenAI-compatible endpoint
 * (OpenRouter, local Ollama / LM Studio, LiteLLM...), or a subscription through the
 * official command-line tool the user has installed and signed in to (desktop only).
 */
export type Api = "openai" | "anthropic" | "gemini" | "cli";
export type Auth = "bearer" | "x-api-key" | "x-goog-api-key" | "none";

export interface ProviderPreset {
  id: string;
  label: string;
  group: "KEY" | "LOCAL" | "SUBSCRIPTION" | "CUSTOM";
  api: Api;
  baseUrl: string;
  auth: Auth;
  needsKey: boolean;
  keyUrl?: string; // where to create a key
  modelHint?: string; // placeholder text for the model field
  desktopOnly?: boolean;
  note?: string;
}

export const PRESETS: ProviderPreset[] = [
  { id: "anthropic", label: "ANTHROPIC (CLAUDE)", group: "KEY", api: "anthropic", baseUrl: "https://api.anthropic.com/v1", auth: "x-api-key", needsKey: true, keyUrl: "https://platform.claude.com/settings/keys", modelHint: "claude-sonnet-5-5" },
  { id: "openai", label: "OPENAI", group: "KEY", api: "openai", baseUrl: "https://api.openai.com/v1", auth: "bearer", needsKey: true, keyUrl: "https://platform.openai.com/api-keys" },
  { id: "gemini", label: "GOOGLE GEMINI", group: "KEY", api: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", auth: "x-goog-api-key", needsKey: true, keyUrl: "https://aistudio.google.com/apikey" },
  { id: "openrouter", label: "OPENROUTER (ANY MODEL)", group: "KEY", api: "openai", baseUrl: "https://openrouter.ai/api/v1", auth: "bearer", needsKey: true, keyUrl: "https://openrouter.ai/keys" },
  { id: "xai", label: "XAI (GROK)", group: "KEY", api: "openai", baseUrl: "https://api.x.ai/v1", auth: "bearer", needsKey: true, keyUrl: "https://console.x.ai" },
  { id: "mistral", label: "MISTRAL", group: "KEY", api: "openai", baseUrl: "https://api.mistral.ai/v1", auth: "bearer", needsKey: true, keyUrl: "https://console.mistral.ai/api-keys" },
  { id: "groq", label: "GROQ", group: "KEY", api: "openai", baseUrl: "https://api.groq.com/openai/v1", auth: "bearer", needsKey: true, keyUrl: "https://console.groq.com/keys" },
  { id: "deepseek", label: "DEEPSEEK", group: "KEY", api: "openai", baseUrl: "https://api.deepseek.com/v1", auth: "bearer", needsKey: true, keyUrl: "https://platform.deepseek.com/api_keys" },
  { id: "ollama", label: "OLLAMA (LOCAL)", group: "LOCAL", api: "openai", baseUrl: "http://localhost:11434/v1", auth: "none", needsKey: false, modelHint: "llama3.2", note: "IN A BROWSER, START OLLAMA WITH OLLAMA_ORIGINS=* SO THE PAGE MAY CALL IT." },
  { id: "lmstudio", label: "LM STUDIO (LOCAL)", group: "LOCAL", api: "openai", baseUrl: "http://localhost:1234/v1", auth: "none", needsKey: false },
  { id: "custom", label: "OPENAI-COMPATIBLE (CUSTOM URL)", group: "CUSTOM", api: "openai", baseUrl: "https://", auth: "bearer", needsKey: false, note: "ANY SERVER THAT SPEAKS /chat/completions: LITELLM, VLLM, AZURE, TOGETHER, FIREWORKS…" },
  { id: "codex-cli", label: "CHATGPT PLAN VIA CODEX CLI", group: "SUBSCRIPTION", api: "cli", baseUrl: "codex", auth: "none", needsKey: false, desktopOnly: true, note: "INSTALL CODEX CLI AND RUN `codex login` ONCE. MAGI RUNS IT FOR YOU; YOUR CHATGPT PLAN PAYS." },
  { id: "claude-cli", label: "CLAUDE PLAN VIA CLAUDE CODE", group: "SUBSCRIPTION", api: "cli", baseUrl: "claude", auth: "none", needsKey: false, desktopOnly: true, modelHint: "sonnet", note: "INSTALL CLAUDE CODE AND SIGN IN ONCE. MAGI RUNS THE UNMODIFIED `claude` TOOL ON THIS COMPUTER; ANTHROPIC'S TERMS FOR YOUR PLAN APPLY." },
  { id: "gemini-cli", label: "GOOGLE ACCOUNT VIA GEMINI CLI", group: "SUBSCRIPTION", api: "cli", baseUrl: "gemini", auth: "none", needsKey: false, desktopOnly: true, note: "INSTALL GEMINI CLI AND SIGN IN ONCE WITH YOUR GOOGLE ACCOUNT." },
];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id) ?? PRESETS[PRESETS.length - 1];

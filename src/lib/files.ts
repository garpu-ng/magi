/* Save and open small text files: native dialogs on desktop, download / file picker in a browser. */
import { isDesktop } from "./platform";

export async function saveText(name: string, content: string, mime = "text/plain"): Promise<string | null> {
  if (isDesktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string | null>("save_text_file", { defaultName: name, content });
  }
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return name;
}

export async function openText(): Promise<string | null> {
  if (isDesktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string | null>("open_text_file");
  }
  return new Promise((res) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".json,application/json";
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f || f.size > 1_000_000) return res(null);
      res(await f.text());
    };
    inp.click();
  });
}

export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

/** 安裝到主畫面。瀏覽器的安裝事件只發一次，需在啟動時就接住。 */
import { ref } from "vue";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

const pending = ref<InstallEvent | null>(null);
const installed = ref(false);

export function captureInstallPrompt() {
  installed.value = window.matchMedia("(display-mode: standalone)").matches;
  // 攔下瀏覽器自動跳出的提示，只在設定頁由使用者主動安裝
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pending.value = event as InstallEvent;
  });
  window.addEventListener("appinstalled", () => {
    installed.value = true;
    pending.value = null;
  });
}

export function useInstall() {
  async function install() {
    const event = pending.value;
    if (!event) return;
    pending.value = null;
    await event.prompt();
  }
  return { canInstall: pending, installed, install };
}

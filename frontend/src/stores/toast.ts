/** 簡短的操作回饋；可附一個動作（例如「復原」）。 */
import { defineStore } from "pinia";

let timer: ReturnType<typeof setTimeout> | undefined;

interface Toast {
  message: string;
  actionLabel?: string;
  action?: () => void;
}

export const useToastStore = defineStore("toast", {
  state: () => ({ current: null as Toast | null }),
  actions: {
    show(toast: Toast, durationMs = 6000) {
      clearTimeout(timer);
      this.current = toast;
      timer = setTimeout(() => (this.current = null), durationMs);
    },
    runAction() {
      const action = this.current?.action;
      this.dismiss();
      action?.();
    },
    dismiss() {
      clearTimeout(timer);
      this.current = null;
    }
  }
});

<script setup lang="ts">
import AppToast from "@/components/AppToast.vue";
import BottomNav from "@/components/BottomNav.vue";
import UpdatePrompt from "@/components/UpdatePrompt.vue";
import { useReminderWatcher } from "@/composables/useReminderWatcher";

useReminderWatcher();
</script>

<template>
  <BottomNav />
  <main class="app-main">
    <router-view />
  </main>
  <AppToast />
  <UpdatePrompt />
</template>

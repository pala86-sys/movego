<script setup lang="ts">
import AppToast from "@/components/AppToast.vue";
import BottomNav from "@/components/BottomNav.vue";
import { useReminderWatcher } from "@/composables/useReminderWatcher";

useReminderWatcher();
</script>

<template>
  <BottomNav />
  <main class="app-main">
    <router-view />
  </main>
  <AppToast />
</template>

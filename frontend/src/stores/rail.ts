/** 台鐵、高鐵的資料入口；查詢條件與結果由各畫面自己保存。 */
import { defineStore } from "pinia";

import { fetchRailStations, fetchRailTimetable, fetchRailTrain, fetchTraBoard } from "@/api/rail";

export const useRailStore = defineStore("rail", {
  actions: {
    stations: fetchRailStations,
    timetable: fetchRailTimetable,
    train: fetchRailTrain,
    board: fetchTraBoard
  }
});

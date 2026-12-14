/** 由收藏與通勤推得使用者在意的交通工具與路線，全部在本機計算。 */
import { computed } from "vue";

import { useCommutesStore } from "@/stores/commutes";
import { useFavoritesStore } from "@/stores/favorites";
import type { AlertType, Interests } from "@/utils/rail";
import { parseRailKey } from "@/utils/rail";

export function useInterests() {
  const favorites = useFavoritesStore();
  const commutes = useCommutesStore();

  return computed<Interests>(() => {
    const types = new Set<AlertType>();
    const keywords = new Set<string>();
    for (const item of favorites.items) {
      if (item.type === "metro-station") {
        types.add("metro");
        keywords.add(item.key);
      } else if (item.type === "bus-route" || item.type === "bus-stop") {
        types.add("bus");
        // 收藏標籤以路線名稱開頭，例如「307 公車」「307 往 …」
        keywords.add(item.label.split(/\s/)[0]);
      } else if (item.type === "rail-od" || item.type === "rail-station") {
        types.add(parseRailKey(item.key).system);
      }
    }
    for (const commute of commutes.items) {
      types.add(commute.mode);
      if (commute.from) keywords.add(commute.from);
      if (commute.to) keywords.add(commute.to);
      if (commute.bus) keywords.add(commute.bus.label.split(/\s/)[0]);
    }
    return { types: [...types], keywords: [...keywords] };
  });
}

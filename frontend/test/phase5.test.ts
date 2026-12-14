import { isCommute, type Commute } from "../src/utils/commute";
import { buildIcs, minutesUntilLeave, planLeave } from "../src/utils/leave";
import { metroStationFor } from "../src/utils/rail";

const commute = (change: Partial<Commute> = {}): Commute => ({
  id: "a",
  name: "上班,早",
  icon: "briefcase",
  mode: "metro",
  from: "淡水",
  to: "台北車站",
  days: [1, 2],
  start: "",
  end: "",
  createdAt: 0,
  arriveBy: "09:00",
  walkMinutes: 8,
  bufferMinutes: 5,
  ...change
});

describe("出門時間建議", () => {
  it("以抵達時間回推，自填車程優先", () => {
    expect(planLeave(commute(), 34)).toMatchObject({ leaveAt: "08:13", total: 47 });
    expect(planLeave(commute({ rideMinutes: 50 }), 34)?.leaveAt).toBe("07:57");
    expect(planLeave(commute(), null)).toBeNull();
    expect(planLeave(commute({ arriveBy: undefined }), 34)).toBeNull();
  });

  it("跨到前一天時調整星期", () => {
    const late = commute({ arriveBy: "00:10" });
    const plan = planLeave(late, 30)!;
    expect(plan).toMatchObject({ leaveAt: "23:27", previousDay: true });
    expect(buildIcs(late, plan)).toContain("BYDAY=SU,MO");
  });

  it("只在出門前十分鐘提示", () => {
    const plan = planLeave(commute(), 34)!;
    // 2026-12-14 是星期一
    expect(minutesUntilLeave(commute(), plan, new Date(2026, 11, 14, 8, 5))).toBe(8);
    expect(minutesUntilLeave(commute(), plan, new Date(2026, 11, 14, 7, 0))).toBeNull();
    expect(minutesUntilLeave(commute(), plan, new Date(2026, 11, 14, 8, 14))).toBeNull();
    expect(minutesUntilLeave(commute(), plan, new Date(2026, 11, 16, 8, 5))).toBeNull();
  });

  it("行事曆事件從下一個適用日開始並跳脫文字", () => {
    const ics = buildIcs(commute(), planLeave(commute(), 34)!, new Date("2026-12-16T00:00:00Z"))!;
    expect(ics).toContain("DTSTART;TZID=Asia/Taipei:20261221T081300");
    expect(ics).toContain("SUMMARY:出門：上班\\,早");
    expect(buildIcs(commute({ days: [] }), planLeave(commute(), 34)!)).toBeNull();
  });

  it("匯入時拒絕不合理的分鐘數", () => {
    expect(isCommute({ ...commute() })).toBe(true);
    expect(isCommute({ ...commute(), walkMinutes: -1 })).toBe(false);
    expect(isCommute({ ...commute(), arriveBy: "九點" })).toBe(false);
  });

  it("鐵路車站對應捷運轉乘", () => {
    expect(metroStationFor("tra", "臺北")).toBe("台北車站");
    expect(metroStationFor("thsr", "松山")).toBeNull();
  });
});

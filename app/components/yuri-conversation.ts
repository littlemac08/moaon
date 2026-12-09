import { homeBriefing, outsideBriefingScope, questionTopic, type BriefingData, type BriefingTopic } from "./home-briefing";
import type { YuriCard } from "./yuri-surface";

const lifeTopics = new Set<BriefingTopic>(["lifeTime", "todayLife", "routine", "routinePeak"]);
const workTopics = new Set<BriefingTopic>(["workTime", "todayWork", "work", "workPeak", "workTimePeak"]);

function subjectTime(previous: BriefingTopic | null, today: boolean): BriefingTopic {
  if (previous && lifeTopics.has(previous)) return today ? "todayLife" : "lifeTime";
  if (previous && workTopics.has(previous)) return today ? "todayWork" : "workTime";
  if (previous === "tokens") return today ? "help" : "tokens";
  return today ? "todayOverview" : "balance";
}

function replyTopic(q: string, previous: BriefingTopic | null): BriefingTopic {
  // An elliptical follow-up can carry the last answer's period. A fully specified question starts afresh.
  const followup = q.replace(/^(?:그럼|그러면|그렇다면|그러고보니)/, "");
  const wasToday = previous === "todayLife" || previous === "todayWork" || previous === "todayOverview";
  const today = q.includes("오늘");
  if (/^(오늘|하루)(은|는|로|기록은|시간은|어때|은어때)?$/.test(followup)) return subjectTime(previous, true);
  if (/^(이번주|한주|주간)(은|는|로|전체는|합계는|기록은|시간은|는어때)?$/.test(followup)) return subjectTime(previous, false);
  const compare = /균형|밸런스|워라밸|일과나|나와일|나를위해(?:서)?만|(?:어디|어느쪽)에(?:시간을)?더썼/.test(q);
  const compareFollowup = /^(?:둘(?:을|이)?|시간)?비교해줘$/.test(followup);
  if (compare || compareFollowup) return today || (wasToday && compareFollowup) ? "todayOverview" : "balance";
  if (previous && /^(추천해줘|조언해줘|어떻게하면좋을까|뭐부터할까|어떻게맞춰|뭘하면좋을까)$/.test(followup)) return "balance";
  if (previous && /^(언제|어느날|무슨요일|가장오래한날은?|언제가장(?:오래|많이)(?:했어|썼어)?)$/.test(followup)) {
    if (lifeTopics.has(previous)) return "routinePeak";
    if (workTopics.has(previous)) return previous === "work" || previous === "workPeak" ? "workPeak" : "workTimePeak";
  }
  if (/^(?:일|업무|작업|워크|work)(?:은|는|도)?$/.test(followup)) return wasToday ? "todayWork" : "workTime";
  if (/^(?:루틴|라이프|life|나를위해(?:서)?|나만의시간)(?:은|는|도)?$/.test(followup)) return wasToday ? "todayLife" : "lifeTime";
  const topic = questionTopic(q);
  if (topic === "overview") return "balance";
  return topic;
}

export function getYuriReply(input: string, previousTopic: BriefingTopic | null, data: BriefingData): { topic: BriefingTopic; card: YuriCard } {
  const q = input.trim().toLowerCase().replace(/[\s?？!.~]+/g, "");
  if (/^(유리야?)?(안녕|안녕하세요|반가워)$/.test(q)) return { topic: previousTopic ?? "help",
    card: { title: "반가워요. 오늘은 어떤 시간이 궁금해요?", body: "나를 위해 쓴 시간이나 AI로 일한 시간을 물어보세요." } };
  if (/^(고마워요?|고맙습니다|감사합니다|고마워유리야)$/.test(q)) return { topic: previousTopic ?? "help",
    card: { title: "또 궁금한 기록이 생기면 불러주세요." } };
  if (outsideBriefingScope(q)) return { topic: "help", card: {
    title: "유리는 오늘과 이번 주의 전체 기록을 함께 봐요",
    body: "다른 날짜의 루틴은 나의 기록에서, 에이전트별 AI 작업은 Work에서 살펴볼 수 있어요.",
    actions: [{ id: "#life/history", label: "나의 기록 보기" }, { id: "#work/tasks", label: "작업리스트 보기" }],
  } };
  if (previousTopic && previousTopic !== "help" && /^(?:그럼|근데|그건|그게|그런데)?(?:왜|왜그래|왜그런거야|어떻게계산해|기준이뭐야)$/.test(q)) {
    const card = homeBriefing(previousTopic, data);
    let reason: string;
    if (previousTopic === "balance" || previousTopic === "overview") {
      reason = "Life와 Work를 합친 시간에서 각각의 몫이 40~60%면 고르게 썼다고 봐요. 두 기록을 모두 확인할 수 있을 때만 비교해요.";
    } else if (lifeTopics.has(previousTopic)) {
      reason = "Life는 마치고 저장한 루틴 시간을 더해요. 진행 중인 타이머는 저장한 뒤에 반영돼요.";
    } else if (previousTopic === "tokens") {
      reason = "연결된 AI가 완료된 요청에 보고한 토큰만 더해요. 토큰을 제공하지 않은 요청은 합계에서 빠져요.";
    } else if (previousTopic === "work" || previousTopic === "workPeak") {
      reason = "AI 요청별 누적 시간은 소요 시간이 확인된 요청 하나하나를 더한 값이에요. 동시에 진행된 요청도 각각 포함해요.";
    } else if (previousTopic === "todayOverview") {
      reason = "오늘 저장한 루틴과 오늘 AI가 작업한 시간을 봐요. AI 작업끼리 겹친 구간은 한 번만 계산해요.";
    } else {
      reason = "연결된 AI의 작업 시간을 합치되, 여러 AI가 동시에 일한 구간은 한 번만 세요.";
    }
    return { topic: previousTopic, card: { title: "이렇게 집계했어요", body: reason, actions: card.actions } };
  }
  const topic = replyTopic(q, previousTopic);
  return { topic, card: homeBriefing(topic, data) };
}

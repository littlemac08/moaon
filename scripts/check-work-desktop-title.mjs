import assert from "node:assert/strict";
import { desktopTaskTitle } from "../public/work/moaon-desktop.mjs";

const message = (...content) => ({ type: "userMessage", content });
const input = text => ({ type: "text", text });

assert.equal(desktopTaskTitle(message(input("오늘 페이지에서&#x20;\n 요일 카드 패딩을 넓혀줘"))),
  "오늘 페이지에서 요일 카드 패딩을 넓혀줘");
assert.equal(desktopTaskTitle(message(input("모먼트 **영상** 내보내기 고쳐줘\n\n추가 배경 설명"))),
  "모먼트 영상 내보내기 고쳐줘");
assert.equal(desktopTaskTitle(message(
  input("<environment_context>\n<cwd>/Users/private/work</cwd>\n</environment_context>"),
  input("# Files mentioned by the user:\n## screenshot.png: /private/folder/screenshot.png\nImage attachment: true\n\n## My request:"),
  { type: "localImage", path: "/private/photos/personal.png" }, input("모먼트 하단 배경을 투명하게 해줘")
)), "모먼트 하단 배경을 투명하게 해줘");
assert.equal(desktopTaskTitle("commit abcdef1234567890\nAuthor: ignored\nDate: ignored\n\n    private commit subject\n(END)\n푸시한 커밋 어디 있어?"),
  "푸시한 커밋 어디 있어?");
assert.equal(desktopTaskTitle("```json\n{\"private\": 1}\n```\n업로드 오류 수정"), "업로드 오류 수정");
assert.equal(desktopTaskTitle("배포 확인 https://x.test/?token=secret /Users/me/file"), "배포 확인 링크 파일");
assert.equal(desktopTaskTitle("API_KEY=\"my private key\" 인증 점검"), "비공개 값 인증 점검");
assert.equal(desktopTaskTitle("sk-1234567890abcdefghi 연결 오류"), "비공개 값 연결 오류");
assert.equal(desktopTaskTitle("비밀번호: abc123 로그인 오류 수정"), "비공개 값 로그인 오류 수정");
assert.equal(desktopTaskTitle('<image name="preview" path="/private/screen.png"/>\n[Image #1] 카드 수정'), "카드 수정");
assert.equal(desktopTaskTitle("[모아온](https://secret.test/path) 배포 확인"), "모아온 배포 확인");
for (const item of [
  { type: "agentMessage", content: [input("private answer")] },
  { type: "reasoning", text: "private reasoning" },
  message({ type: "image", url: "data:image/png;base64,secret" }),
  message(input("<environment_context>\n<cwd>/private/me</cwd>\n</environment_context>")),
  "# Files mentioned by the user:\n## private.png: /private/screenshot.png",
  "```sh\nsecret\n", "https://example.com/?token=sensitive", "Bearer test-secret",
  "-----BEGIN PRIVATE KEY-----\nc2VjcmV0\n-----END PRIVATE KEY-----"
]) assert.equal(desktopTaskTitle(item), null);
const clipped = desktopTaskTitle("가" + "🐋".repeat(80));
assert.equal(Array.from(clipped).length, 64);
assert.ok(clipped.endsWith("🐋…"));
console.log("Desktop task titles passed user-only extraction, envelopes, pasted logs, redaction and Unicode length checks.");

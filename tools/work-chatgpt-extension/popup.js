const form = document.querySelector('#settings');
const keyInput = document.querySelector('#key');
const enabledInput = document.querySelector('#enabled');
const titleInput = document.querySelector('#title');
const retryButton = document.querySelector('#retry');
const feedback = document.querySelector('#feedback');
let busy = false;

async function refresh(message, updateForm = false) {
  if (busy) return;
  busy = true;
  try {
    const state = await chrome.runtime.sendMessage(message);
    if (!state || typeof state.enabled !== 'boolean') throw Error(state?.error || '설정을 불러오지 못했어요.');
    if (updateForm) {
      keyInput.value = '';
      keyInput.placeholder = state.hasKey ? '키 저장됨 · 변경하려면 입력' : '연결기에 표시된 키';
      titleInput.value = state.title;
      enabledInput.checked = state.enabled;
    }
    const status = state.enabled ? (state.active ? '작업 ' + state.active + '건 기록 중' : '다음 요청부터 자동 기록') : '자동 기록 꺼짐';
    const upload = state.pending ? '전송 대기 ' + state.pending + '건' :
      state.uploadedAt ? '최근 전송 ' + new Date(state.uploadedAt).toLocaleTimeString('ko-KR', { hour:'numeric', minute:'2-digit' }) : '전송된 기록 없음';
    document.querySelector('#activity').textContent = status + ' · ' + upload;
    feedback.textContent = state.error;
    retryButton.hidden = !state.pending;
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    busy = false;
  }
}
form.addEventListener('submit', event => {
  event.preventDefault();
  void refresh({ type: 'settings', enabled: enabledInput.checked, key: keyInput.value, title: titleInput.value }, true);
});
retryButton.addEventListener('click', () => { void refresh({ type: 'retry' }); });
void refresh({ type: 'status' }, true);
setInterval(() => { void refresh({ type: 'status' }); }, 2500);

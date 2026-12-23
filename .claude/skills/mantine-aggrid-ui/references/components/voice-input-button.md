# VoiceInputButton · useSpeechRecognition

말로 글을 넣는 마이크 단추다(`VoiceInputButton`). 누르면 듣고, 다시 누르면 멈춘다. 말하는 중 글과 확정 글을 호출부에 넘긴다. 브라우저 음성 인식(Web Speech API)을 쓰고, 없는 브라우저에서는 그리지 않는다.

- import: `import { VoiceInputButton, type VoiceInputButtonProps, type VoiceInputButtonHandle, useSpeechRecognition, getSpeechRecognition, speechErrorText, type UseSpeechRecognitionOptions, type SpeechRecognitionState, type SpeechRecognitionLike } from "@dk-oasis/shared/voice-input";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣는다)
- 소스: `src/frontend/shared/src/components/voice-input/VoiceInputButton.tsx`, `useSpeechRecognition.ts`
- Part B 허용 목록(§1): `voice-input` SHOULD (Part B §18 로 등록).

## 언제 쓰나

- 쓴다: 글 입력 칸 옆에서 말로 글을 넣게 할 때. 예: `ChatPanel` 입력 칸(「AI 도우미」).
- 쓰지 않는다:
  - 말하면 바로 실행·저장 → 쓰지 않는다. 인식 글은 틀릴 수 있다. 사람이 글을 보고 직접 보낸다.
- 받은 글을 어디에 넣을지는 호출부가 정한다. 부품은 글만 넘긴다.
- 한 번 말하면 끝난다(`continuous=false`). 말을 멈추면 브라우저가 확정하고 듣기를 끝낸다.
- 기본 언어는 `ko-KR` 이다.
- 음성 인식이 없는 브라우저(파이어폭스 등)와 서버 그리기에서는 `null` 이다. 마운트 뒤에 판정하므로 첫 그리기에서도 `null` 이다.
- 듣는 중에는 위험 색으로 채우고 잔잔히 깜빡인다. 움직임 줄이기 설정이면 깜빡이지 않는다.
- `aria-label` 은 늘 「음성으로 입력」이다. 듣는 중은 `aria-pressed="true"`·`data-listening="true"` 로 알린다. `title` 만 「음성 입력 멈추기」로 바뀐다.
- 멈추는 중(브라우저의 끝 알림 전)에 또 누르면 아무 일도 하지 않는다.
- 밖에서 멈추려면 `ref`(`VoiceInputButtonHandle` = `{ stop() }`)를 준다. 예: 사람이 입력 칸에 직접 쓰기 시작할 때.
- 공통 `Button` 이 아니다. AI 도우미 단추 목록(screen-ops)에 오르지 않는다. 마이크는 사람만 켠다.
- 처음 누르면 브라우저가 마이크 권한을 묻는다. 마이크 권한은 보안 주소(https·localhost·127.0.0.1)에서만 받는다. `http://<IP>` 주소는 `not-allowed` 오류가 난다.
- 크롬·엣지는 소리를 브라우저 회사의 인식 서버로 보낸다. 그 서버에 닿지 않는 망에서는 `network` 오류가 난다.

## 오류 문구

| 코드 | 문구 |
|---|---|
| `not-allowed` | 마이크 권한이 없습니다. 브라우저 주소창의 마이크 권한을 허용하세요 |
| `no-speech` | 말소리를 듣지 못했습니다 |
| `network` | 음성 인식 서버에 연결하지 못했습니다 |
| `audio-capture` | 마이크를 찾지 못했습니다 |
| `aborted` | 알리지 않는다(멈춤·언마운트) |

`no-speech` 밖의 오류(네트워크·권한 등) 뒤에는 남은 중간 글을 `onFinal` 로 주지 않는다.
| 그 밖 | 음성 인식 오류: `<코드>` |

`onError` 를 주면 호출부가 문구를 보인다. 없으면 단추 옆 말풍선(`role="alert"`)으로 5초 보인다.

## 표준 사용

```tsx
import { useRef, useState } from "react";
import { VoiceInputButton, type VoiceInputButtonHandle } from "@dk-oasis/shared/voice-input";
import { Textarea } from "@dk-oasis/shared/form";

const joinText = (base: string, text: string) => (base && !/\s$/.test(base) ? `${base} ${text}` : base + text);

export function MemoInput() {
  const [memo, setMemo] = useState("");
  const base = useRef<string | null>(null);
  const voice = useRef<VoiceInputButtonHandle>(null);
  const put = (text: string) => {
    if (base.current != null) setMemo(joinText(base.current, text));
  };
  // 사람이 직접 쓰면 듣기를 멈추고 뒤에 오는 글은 버린다.
  const cut = () => {
    if (base.current == null) return;
    base.current = null;
    voice.current?.stop();
  };
  return (
    <div style={{ display: "flex", gap: 4 }}>
      <Textarea
        value={memo}
        onChange={(v) => {
          cut();
          setMemo(v);
        }}
        onCompositionStart={cut}
        aria-label="메모"
      />
      <VoiceInputButton
        ref={voice}
        onStart={() => {
          base.current = memo;
        }}
        onInterim={put}
        onFinal={(text) => {
          put(text);
          base.current = null;
        }}
        onEnd={() => {
          base.current = null;
        }}
      />
    </div>
  );
}
```

## Props

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `onFinal` | `(text) => void` | — | 확정 글. 확정 없이 끝나면 마지막 중간 글. 글이 없으면 부르지 않는다 |
| `onInterim` | `(text) => void` | — | 말하는 중 이번 말 전체. 받을 때마다 앞에 받은 중간 글을 바꿔 쓴다(더하지 않는다) |
| `onStart` / `onEnd` | `() => void` | — | 듣기 시작·끝(확정·오류·멈춤, `stop()` 이 실패해도). 입력 칸의 앞 글을 잡아 두고 놓을 때 |
| `ref` | `Ref<VoiceInputButtonHandle>` | — | `ref.current.stop()` 으로 밖에서 멈춘다 |
| `onError` | `(message) => void` | — | 오류 한 줄(한국어). 없으면 단추 말풍선 |
| `lang` | `string` | `"ko-KR"` | 인식 언어 |
| `silenceMs` | `number` | 없음 | 말이 멈춘 뒤 이만큼 조용하면 듣기를 끝낸다. 주면 쉬어도 이어 듣는다(continuous). 그 전에 브라우저가 스스로 끝내면 다시 켜서 남은 시간을 이어 센다. 없으면 한 번 말하면 브라우저가 끝낸다 |
| `onSilence` | `() => void` | 없음 | silenceMs 로 끝날 때. onFinal·onEnd 보다 먼저 온다 |
| `disabled` | `boolean` | `false` | 막기. 듣는 중에 막히면 멈춘다 |
| `size` | `MantineSize` | `"md"` | 단추 크기 |
| `className` / `style` / `testId` | | `testId="voice-input-button"` | |

## 훅 — useSpeechRecognition

단추 없이 인식만 쓸 때. `useSpeechRecognition({ lang, onStart, onInterim, onFinal, onError, onEnd })` 는 `{ supported, listening, start, stop, toggle }` 를 돌려준다.

- 콜백은 늘 마지막 것을 부른다. `useCallback` 으로 감싸지 않아도 된다.
- `stop()` 은 들은 데까지 확정하고 끝낸다. 언마운트하면 `abort()` 하고 더는 콜백을 부르지 않는다.
- `getSpeechRecognition()` 은 이 브라우저의 생성자(없으면 `null`), `speechErrorText(code)` 는 오류 문구다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `onFinal` 에서 바로 보냄·저장함 | 입력 칸에 넣고 사람이 확인해 보낸다 |
| `onInterim` 글을 입력 칸에 계속 더함 | 듣기 시작 때 글(`onStart`)을 잡아 두고 그 뒤를 바꿔 쓴다 |
| 사람이 보낸 뒤 늦게 온 확정 글이 입력 칸에 다시 참 | 보낼 때 잡아 둔 앞 글을 놓고(`null`) `ref.current.stop()` 한다. 놓은 뒤 받은 글은 버린다 |
| 듣는 중 사람이 친 글을 다음 중간 글이 덮음 | 입력 칸 `onChange`·`onCompositionStart`·글 넣는 키에서 앞 글을 놓고 `ref.current.stop()` 한다 |
| 서버 그리기에서 `window.webkitSpeechRecognition` 을 봄 | 부품·훅이 마운트 뒤에 본다. 화면이 따로 보지 않는다 |
| 공통 `Button` 으로 마이크 단추를 만듦 | `VoiceInputButton` 을 쓴다. 공통 `Button` 은 AI 단추 목록에 오른다 |

- 손잡이(ref)는 `stop()` 과 `toggle()`(단추를 누른 것과 같다, 막혔으면 아무 일도 없음)을 준다. `shortcutLabel` 을 주면 말풍선에 「음성으로 입력 (Ctrl+Shift+Space)」처럼 붙인다. 키는 호출부가 듣는다.

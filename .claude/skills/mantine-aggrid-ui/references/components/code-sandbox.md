# code-sandbox (runInSandbox)

믿지 않는 JavaScript 를 격리된 자리에서 실행한다(`runInSandbox`). 코드는 `sandbox="allow-scripts"` iframe 안 blob Worker 에서 돌고, 밖으로는 허용한 이름의 함수만 부른다.

- import: `import { runInSandbox, SANDBOX_DEFAULT_LIMITS, type RunInSandboxOptions, type SandboxResult, type SandboxLimits, type SandboxFailureKind, type SandboxChannel } from "@dk-oasis/shared/code-sandbox";`
- 소스: `src/frontend/shared/src/code-sandbox/host.ts`, `frame-source.ts`
- Part B 허용 목록(§1): `code-sandbox` OPTIONAL (Part B §18 로 등록). 화면 모듈은 쓰지 않는다. 쓰는 곳은 포털 「AI 도우미」다.

## 언제 쓰나

- 쓴다: AI 가 쓴 코드처럼 믿을 수 없는 코드를 실행할 때.
- 쓰지 않는다: 화면 로직, 계산식(→ `evalex`).
- 코드에서 네트워크·저장소·DOM·쿠키에 닿을 수 없다. `screen.이름(...)` 만 있고, 이름은 `functions` 에 적은 것만 된다.
- `call(name, args)` 의 인자는 **믿지 않는 값**이다. 받는 쪽에서 모양을 확인한다.

## 표준 사용

```ts
import { runInSandbox } from "@dk-oasis/shared/code-sandbox";

export async function run(code: string, signal: AbortSignal): Promise<string> {
  const r = await runInSandbox(code, {
    functions: ["rows"],
    call: async (name) => (name === "rows" ? [{ id: 1 }] : null),
    signal,
  });
  return r.ok ? JSON.stringify(r.value) : `${r.kind}: ${r.error}`;
}
```

## 제한

| 값 | 기본 |
|---|---|
| `computeMs` 계산 시간(함수를 기다리는 시간 제외) | 5초 |
| `totalMs` 전체 시간 | 60초 |
| `maxCalls` 함수 호출(이름별 상한이 있는 함수는 빼고 센다) | 200번 |
| `maxCallsByName` | `search` 5번, `open` 2번 |

실패는 던지지 않고 `{ ok: false, kind, error }` 로 온다. `kind`: `error`(코드 오류)·`timeout`·`limit`·`aborted`·`unavailable`(격리 자리를 못 엶).

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `call` 에서 이름으로 객체 메서드를 바로 부름(`api[name](...args)`) | 이름마다 `switch` 로 적는다 |
| `openChannel` 을 실제 코드에서 바꿈 | 시험에서만 쓴다 |

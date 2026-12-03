/** 격리 실행 제한값. */
export interface SandboxLimits {
  /** 계산 시간(밖의 함수를 기다리는 시간은 세지 않는다). */
  computeMs: number;
  /** 한 번 실행 전체 시간(함수를 기다리는 시간 포함). */
  totalMs: number;
  /** 밖의 함수 호출 수(이름별 상한을 따로 둔 함수는 빼고 센다). */
  maxCalls: number;
  /** 함수 이름별 호출 수. */
  maxCallsByName?: Readonly<Record<string, number>>;
}

export const SANDBOX_DEFAULT_LIMITS: SandboxLimits = {
  computeMs: 5_000,
  totalMs: 60_000,
  maxCalls: 200,
  maxCallsByName: { search: 5, open: 2 },
};

export type SandboxFailureKind = "error" | "timeout" | "limit" | "aborted" | "unavailable";

export type SandboxResult = { ok: true; value: unknown } | { ok: false; error: string; kind: SandboxFailureKind };

/** 격리 실행 자리와의 통로. 실제는 sandbox iframe + Worker, 시험은 가짜를 넣는다. */
export interface SandboxChannel {
  post(message: unknown): void;
  onMessage(cb: (message: unknown) => void): void;
  /** Worker 를 끊고 자리를 없앤다. */
  close(): void;
}

export interface RunInSandboxOptions {
  /** 코드 안에서 `screen.이름(...)` 으로 부를 수 있는 함수 이름. 이 밖의 이름은 거절한다. */
  functions: readonly string[];
  /** 함수 호출을 실제로 처리한다. 인자는 믿지 않는 값이다(모양을 확인하지 않고 온다). */
  call: (name: string, args: unknown[]) => Promise<unknown>;
  signal?: AbortSignal;
  limits?: Partial<SandboxLimits>;
  /** 통로를 여는 함수(시험용). 생략하면 sandbox iframe 을 연다. */
  openChannel?: () => Promise<SandboxChannel>;
}

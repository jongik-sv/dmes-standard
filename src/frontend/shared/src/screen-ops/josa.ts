/** 숫자 끝소리에 받침이 있는가 — 영·일·삼·육·칠·팔은 있고 이·사·오·구는 없다. */
const DIGIT_BATCHIM: Record<string, boolean> = { "0": true, "1": true, "2": false, "3": true, "4": false, "5": false, "6": true, "7": true, "8": true, "9": false };

/**
 * 낱말 끝 글자에 맞는 조사 — 받침이 있으면 앞 것(은·이), 없으면 뒤 것(는·가).
 * 괄호·빈칸·기호로 끝나면 그 앞 글자를 본다(「[행삭제]」·「저장 (2)」). 숫자는 읽는 소리로 본다.
 * 한글·숫자로 끝나지 않으면 「은(는)」 처럼 둘 다 적는다.
 */
export function particle(word: string, pair: "은는" | "이가"): string {
  const [withFinal, without] = [pair[0], pair[1]];
  const last = [...word].reverse().find((ch) => /[\p{L}\p{N}]/u.test(ch));
  if (last === undefined) return `${withFinal}(${without})`;
  if (last in DIGIT_BATCHIM) return DIGIT_BATCHIM[last] ? withFinal : without;
  const code = last.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return `${withFinal}(${without})`;
  return code % 28 === 0 ? without : withFinal;
}

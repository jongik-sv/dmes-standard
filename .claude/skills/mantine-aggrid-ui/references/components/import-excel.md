# importExcel

사용자가 고른 엑셀(.xlsx·.xls)·CSV 파일을 브라우저에서 읽어 시트 하나를 행 목록으로 바꿀 때 쓴다. 행의 키는 머리 줄 이름이다. 서버에 엑셀 읽기 라이브러리가 없으므로 화면이 읽은 행을 묶음으로 나눠 보낸다.

- import: `import { importExcel, missingExcelHeaders, toExcelHeader, type ImportExcelOptions, type ImportExcelResult } from "@dk-oasis/shared/utils";`
- 소스: `src/frontend/shared/src/utils/libExcel.ts`
- 내부 구현: `xlsx`(SheetJS)를 호출 시점에 동적으로 불러와 `XLSX.read` 와 `sheet_to_json(header: 1)` 로 읽는다. `.csv` 파일은 UTF-8 글로 읽고 앞의 BOM 을 뗀다. 다른 형식은 바이트(ArrayBuffer)로 읽는다. `xlsx` 의존성 위치는 [exportToExcel](export-to-excel.md) 과 같다(shared devDependency, 포털 호스트 `m-mcm` dependency).

## 언제 쓰나

- 쓴다: 목록 엑셀·CSV 를 올려 서버에 행으로 보낼 때(예: 기존 컬럼 관리 [엑셀 올리기]). 머리 줄 이름으로 필수 칸을 검사할 때.
- 쓰지 않는다:
  - 내려받기 → [exportToExcel](export-to-excel.md).
  - 서버가 파일 원문을 검사하는 CSV 올리기 → `FileReader.readAsText` 로 원문만 보낸다(예: `m-mdm/pages/dmd/dataCsvUploadPop`).
  - 첨부 파일 저장(파일 그대로 서버에 보관) → 파일 업로드 API.

## 표준 사용

```tsx
import { useRef } from "react";
import { importExcel, missingExcelHeaders } from "@dk-oasis/shared/utils";
import { useMessage } from "@dk-oasis/shared/message-provider";

const REQUIRED = ["OWNER", "TABLE_NAME", "COLUMN_NAME"];

export function useExcelUpload(send: (rows: Record<string, unknown>[], fileName: string) => Promise<void>) {
  const { showMessage } = useMessage();
  const inputRef = useRef<HTMLInputElement>(null);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { header, rows } = await importExcel(file);
      // 필수 머리 이름 검사는 화면이 한다(대소문자·공백 무시).
      if (missingExcelHeaders(header, REQUIRED).length > 0) {
        showMessage({ message: "엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다.", alertType: "warning" });
        return;
      }
      await send(rows, file.name);
    } catch (e) {
      showMessage({ title: "오류", message: e instanceof Error ? e.message : String(e), alertType: "error" });
    } finally {
      // 같은 파일을 다시 고를 수 있게 비운다.
      if (inputRef.current) inputRef.current.value = "";
    }
  };
  // <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
  return { inputRef, onFile };
}
```

- 파일 고르기 칸은 숨긴 `<input type="file">` 이고, 화면 단추가 `inputRef.current?.click()` 으로 연다.
- 행이 많으면(수천 행 이상) 한 번에 보내지 않고 묶음(예: 2,000행)으로 나눠 차례로 보낸다. 진행은 [ProgressBar](loading.md) 로 보인다.

## 변형

### 시트·머리 줄 고르기

```ts
// 이름으로 고른다.
await importExcel(file, { sheet: "MDM_Word_Dictionary" });
// 0부터 센 순번으로 고르고, 머리 줄이 3번 줄(엑셀 줄 번호)이면 headerRow: 3.
await importExcel(file, { sheet: 1, headerRow: 3 });
```

### 머리 이름을 업무 키로 맞추기

`rows` 의 키는 파일 머리 이름 그대로다(대소문자 유지). 업무 키로 읽으려면 머리 이름을 대문자로 맞춘 표를 만든다.

```ts
const byUpper = new Map(header.map((h) => [h.toUpperCase(), h]));
const owner = String(row[byUpper.get("OWNER") ?? "OWNER"] ?? "").trim();
```

## Props

`importExcel(file, opts?): Promise<ImportExcelResult>`

| 인자 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| file | `File` | 필수 | 읽을 파일. 이름이 `.csv` 로 끝나면 UTF-8 CSV 로 읽는다 |
| opts.sheet | `string \| number` | `0` | 시트 이름 또는 0부터 센 순번. 없으면 `시트 「…」 이(가) 파일에 없습니다.` 오류 |
| opts.headerRow | `number` | `1` | 머리 줄의 엑셀 줄 번호(1부터). 그 위 줄은 버린다. 1 미만·정수 아님·시트 줄 수 초과면 오류 |

`ImportExcelResult`

| 필드 | 타입 | 설명 |
|---|---|---|
| sheetNames | `string[]` | 파일의 시트 이름 전체(파일 순서) |
| sheet | `string` | 읽은 시트 이름 |
| header | `string[]` | 머리 줄 이름. 앞뒤 공백을 빼고, 빈 칸은 「열n」(n = 1부터 센 열 번호), 겹치는 이름은 뒤 열에 「(2)」「(3)」 |
| rows | `Record<string, unknown>[]` | 머리 줄 아래 행. 모든 머리 키가 있고 빈 칸은 `""`. 모든 칸이 빈 줄은 뺀다. 엑셀 값은 칸 값 그대로(숫자는 number), CSV 값은 모두 글 |

도우미:

- `missingExcelHeaders(header, required): string[]` — `required` 중 `header` 에 없는 이름. 대소문자·앞뒤 공백을 무시한다.
- `toExcelHeader(cells): string[]` — 머리 줄 칸 값으로 `header` 를 만드는 규칙(위 표) 그대로. `importExcel` 이 쓴다.

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| 값이 늘 글자일 거라 보고 `row.X.trim()` 을 부름 | 엑셀 값은 칸의 값 그대로다(숫자 칸은 number). `String(v ?? "").trim()` 으로 바꾼다. CSV 값은 늘 글이다(`00123` 그대로) |
| 날짜 칸이 `2026-12-21` 글로 올 거라 봄 | 엑셀 날짜 칸은 엑셀 일련번호(number)로 온다. 날짜가 필요하면 화면이 바꾼다 |
| 필수 머리를 `header.includes("OWNER")` 로 검사 | 대소문자·공백이 다른 파일이 많다. `missingExcelHeaders` 를 쓴다 |
| CP949(ANSI) 로 저장한 CSV 를 올림 | CSV 는 UTF-8 로 읽으므로 한글이 깨진다. 엑셀에서 「CSV UTF-8」 로 저장하거나 xlsx 로 올린다 |
| 행 수만 건을 한 요청으로 보냄 | 묶음으로 나눠 보낸다. 파일 안 중복·빈 키는 나누기 전에 전체에서 거른다 |
| 같은 파일을 다시 골라도 `onChange` 가 안 불림 | 다 읽은 뒤 `<input type="file">` 의 `value` 를 `""` 로 비운다 |

## 실제 사용 예

- `src/frontend/m-mdm/pages/dma/lgcColMng/LegacyTab.tsx`: [엑셀 올리기]·[타입 파일 올리기] — 읽은 뒤 머리 검사(XV-001), 빈 키·중복 거르기, 2,000행씩 `upload`·`uploadType`.

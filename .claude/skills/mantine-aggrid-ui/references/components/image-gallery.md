# ImageGallery · ImagePreview · ImageFileInput

이미지 여러 장을 축소 그림 격자로 보여 주고 하나를 고르거나(`ImageGallery`), 고른 그림을 크게 보거나(`ImagePreview`), 올릴 이미지 파일을 고를 때(`ImageFileInput`) 쓴다.

- import: `import { ImageGallery, ImagePreview, ImageFileInput, type ImageGalleryItem, type ImageGalleryProps, type ImagePreviewProps, type ImageFileInputProps, type ImageFileRule, type ImageReject, type ImageRejectReason, DEFAULT_IMAGE_RULE, addImageFiles, formatFileSize, imageTypeLabel, rejectMessage } from "@dk-oasis/shared/image-gallery";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣고, 색·간격은 의미 토큰)
- 소스: `src/frontend/shared/src/components/image-gallery/ImageGallery.tsx`, `ImageFileInput.tsx`, `image-files.ts`
- Part B 허용 목록(§1): `image-gallery` SHOULD (Part B §18 로 등록).

## 언제 쓰나

- 쓴다: 그림을 보고 골라야 하는 목록(불량 이미지, 현장 사진), 이미지를 한 장 이상 첨부하는 등록 창.
- 쓰지 않는다:
  - 글자·숫자로 찾는 목록 → `AgDataGrid`.
  - 이미지가 아닌 파일 → 이 부품은 이미지 형식만 받는다.
- 세 부품 모두 서버를 부르지 않는다. 목록 조회와 업로드는 화면이 한다.
- `ImageGallery` 의 높이는 내용만큼이다. 스크롤은 `PanelFrame` 이나 `ContentPanel scrollY` 가 맡는다.
- `ImageFileInput` 은 규칙(형식·크기·개수·중복)에 맞지 않는 파일을 목록에 넣지 않고 칸 아래에 까닭을 보인다.
- 형식 검사는 브라우저가 준 값으로 한다. 위조할 수 있으므로 저장하는 서버가 파일 내용으로 다시 확인해야 한다.

## 표준 사용

```tsx
import { useState } from "react";
import { PanelFrame } from "@dk-oasis/shared/layout";
import { ImageFileInput, ImageGallery, ImagePreview, type ImageGalleryItem } from "@dk-oasis/shared/image-gallery";

export function PhotoPanel({ items }: { items: ImageGalleryItem[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const selected = items.find((i) => i.id === selectedId);
  return (
    <PanelFrame title="사진" count={items.length}>
      <ImageGallery aria-label="사진" items={items} selectedId={selectedId} onSelect={setSelectedId} />
      <ImagePreview src={selected?.src} alt={selected?.title} />
      <ImageFileInput aria-label="사진 파일" value={files} onChange={setFiles} rule={{ maxFiles: 5 }} />
    </PanelFrame>
  );
}
```

## Props

### ImageGallery

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `items` | `ImageGalleryItem[]` = `{ id; src; title; caption?; badge? }` | — | 그림 목록(이 순서로 그린다). `title` 은 그림 설명(alt)으로도 쓴다. `badge` 는 그림 왼쪽 위에 겹친다 |
| `selectedId` | `string \| null` | `null` | 고른 항목(제어형). 고른 칸은 `aria-pressed="true"` |
| `onSelect` | `(id: string) => void` | — | 칸을 누르면 부른다 |
| `minItemWidth` | `number` | `160` | 한 칸의 최소 폭(px). 칸 수는 놓인 폭으로 정해진다 |
| `emptyMessage` | `string` | `"이미지가 없습니다."` | 0건일 때 글 |
| `aria-label` / `testId` | `string` | `testId="image-gallery"` | 목록 `{p}`, 칸 `{p}-item-{id}`, 0건 `{p}-empty` |

### ImagePreview

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `src` | `string \| null` | — | 그림 주소. 비면 `emptyMessage` |
| `alt` | `string` | `""` | 그림 설명 |
| `height` | `number` | `320` | 상자 높이(px). 그림은 비율을 지키며 안에 맞춘다 |
| `emptyMessage` / `testId` | `string` | `"이미지를 선택하세요."` / `"image-preview"` | |

### ImageFileInput

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `value` | `readonly File[]` | — | 고른 파일(제어형) |
| `onChange` | `(next: File[]) => void` | — | 추가하거나 뺀 뒤의 전체 목록 |
| `rule` | `Partial<ImageFileRule>` = `{ accept?; maxBytes?; maxFiles? }` | png·jpg·gif·webp, 10MB, 10개 | 바꿀 것만 준다 |
| `disabled` | `boolean` | `false` | 고르기·끌어 놓기·빼기를 잠근다 |
| `aria-label` / `testId` | `string` | `"이미지 파일"` / `"image-file-input"` | 뿌리 `{p}`, 파일 칸 `{p}-file`, 목록 `{p}-list`, 거절 안내 `{p}-reject` |

## 순수 함수

| 함수 | 하는 일 |
|---|---|
| `addImageFiles(current, picked, rule?)` | 맞는 파일을 뒤에 붙인 `files` 와 뺀 파일 `rejected`(`type`·`size`·`count`·`duplicate`) |
| `rejectMessage(reject, rule?)` | 뺀 파일 한 건의 안내 글 |
| `formatFileSize(bytes)` | `512B`·`2KB`·`1.5MB` |
| `imageTypeLabel(mime)` | `image/jpeg` → `jpg` |

## 흔한 실수

| 실수 | 바로잡기 |
|---|---|
| `accept` 에 `image/*` 를 줌 | SVG 도 들어온다. 형식을 하나씩 적는다 |
| 화면이 만든 `URL.createObjectURL` 주소를 해제하지 않음 | 화면이 닫힐 때 `URL.revokeObjectURL` 을 부른다. `ImageFileInput` 안의 미리 보기는 부품이 해제한다 |
| `File` 이나 `blob:` 주소를 `useCarryState` 에 넣음 | 새 창에서는 쓸 수 없다. `useState` 로 둔다 |
| 목록에 원본 주소를 줌 | 느려진다. `items[].src` 에는 축소 이미지 주소를 준다 |

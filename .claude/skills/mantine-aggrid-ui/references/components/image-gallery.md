# ImageGallery · ImageGroupList · ImageStrip · ImagePreview · ImageViewer · ImageFileInput

이미지와 동영상 여러 개를 축소 그림 격자(`ImageGallery`)나 묶음마다 한 줄(`ImageGroupList`·`ImageStrip`)로 보여 주고 하나를 고르거나, 고른 그림을 크게 보거나(`ImagePreview`), 창을 열어 원본 크기로 보거나(`ImageViewer`), 올릴 이미지 파일을 고를 때(`ImageFileInput`) 쓴다.

- import: `import { ImageGallery, ImageGroupList, ImageStrip, ImagePreview, ImageViewer, ImageFileInput, type ImageGalleryItem, type ImageGalleryProps, type ImageGroup, type ImageGroupListProps, type ImageStripItem, type ImageStripProps, type ImagePreviewProps, type ImageViewerProps, type ImageFileInputProps, type ImageFileRule, type ImageReject, type ImageRejectReason, DEFAULT_IMAGE_RULE, addImageFiles, formatFileSize, imageTypeLabel, rejectMessage } from "@dk-oasis/shared/image-gallery";` (CSS import 없음 — 컴포넌트가 자기 `<style>` 을 넣고, 색·간격은 의미 토큰)
- 소스: `src/frontend/shared/src/components/image-gallery/ImageGallery.tsx`, `ImageStrip.tsx`, `MediaMark.tsx`, `ImageViewer.tsx`, `ImageFileInput.tsx`, `image-files.ts`
- Part B 허용 목록(§1): `image-gallery` SHOULD (Part B §18 로 등록).

## 언제 쓰나

- 쓴다: 그림을 보고 골라야 하는 목록(불량 이미지, 현장 사진), 이미지를 한 장 이상 첨부하는 등록 창.
- 업무 단위 하나에 그림이 여러 장이면(코일 하나에 사진 열 장) `ImageGroupList` 를 쓴다. 한 줄에 그 묶음의 그림이 모두 보인다. 낱장으로 훑을 때는 `ImageGallery` 를 쓴다.
- 쓰지 않는다:
  - 글자·숫자로 찾는 목록 → `AgDataGrid`.
  - 이미지·동영상이 아닌 파일 → 이 부품은 미리 보기가 되는 형식만 다룬다.
- 모든 부품이 서버를 부르지 않는다. 목록 조회와 업로드는 화면이 한다.
- `ImageGallery`·`ImageGroupList` 의 높이는 내용만큼이다. 스크롤은 `PanelFrame` 이나 `ContentPanel scrollY` 가 맡는다.
- `ImageFileInput` 은 규칙(형식·크기·개수·중복)에 맞지 않는 파일을 목록에 넣지 않고 칸 아래에 까닭을 보인다.
- 형식 검사는 브라우저가 준 값으로 한다. 위조할 수 있으므로 저장하는 서버가 파일 내용으로 다시 확인해야 한다.

## 표준 사용

```tsx
import { useState } from "react";
import { PanelFrame } from "@dk-oasis/shared/layout";
import { ImageFileInput, ImageGallery, ImagePreview, ImageViewer, type ImageGalleryItem } from "@dk-oasis/shared/image-gallery";

export function PhotoPanel({ items }: { items: ImageGalleryItem[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [viewerOpen, setViewerOpen] = useState(false);
  const selected = items.find((i) => i.id === selectedId);
  return (
    <PanelFrame title="사진" count={items.length}>
      <ImageGallery aria-label="사진" items={items} selectedId={selectedId} onSelect={setSelectedId} onOpen={() => setViewerOpen(true)} />
      <ImagePreview src={selected?.src} alt={selected?.title} onOpen={() => setViewerOpen(true)} />
      <ImageViewer open={viewerOpen} src={selected?.src} title={selected?.title} onClose={() => setViewerOpen(false)} />
      <ImageFileInput aria-label="사진 파일" value={files} onChange={setFiles} rule={{ maxFiles: 5 }} />
    </PanelFrame>
  );
}
```

## Props

### ImageGallery

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `items` | `ImageGalleryItem[]` = `{ id; src; title; caption?; badge?; kind?; duration? }` | — | 그림 목록(이 순서로 그린다). `title` 은 그림 설명(alt)으로도 쓴다. `badge` 는 그림 왼쪽 위에 겹친다. `kind="video"` 면 재생 표시와 길이(`duration`)를 겹친다 |
| `selectedId` | `string \| null` | `null` | 고른 항목(제어형). 고른 칸은 `aria-pressed="true"` |
| `onSelect` | `(id: string) => void` | — | 칸을 누르면 부른다 |
| `onOpen` | `(id: string) => void` | — | 칸을 두 번 누르면 부른다. 보통 `ImageViewer` 를 연다 |
| `minItemWidth` | `number` | `160` | 한 칸의 최소 폭(px). 칸 수는 놓인 폭으로 정해진다 |
| `emptyMessage` | `string` | `"이미지가 없습니다."` | 0건일 때 글 |
| `aria-label` / `testId` | `string` | `testId="image-gallery"` | 목록 `{p}`, 칸 `{p}-item-{id}`, 0건 `{p}-empty` |

### ImageGroupList

묶음마다 한 줄이다. 왼쪽에 묶음 이름과 장수, 오른쪽에 그 묶음의 그림을 `ImageStrip` 으로 펼친다.

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `groups` | `ImageGroup[]` = `{ id; title; count; caption?; items }` | — | `count` 는 묶음 전체 장수다. `items` 보다 많으면 「n장 더」 단추가 붙는다 |
| `selectedId` | `string \| null` | `null` | 고른 그림(제어형). 그 그림이 든 줄도 바탕색으로 표시한다 |
| `onSelect` / `onOpen` | `(itemId, groupId) => void` | — | 한 번 누름 / 두 번 누름 |
| `onMore` | `(groupId: string) => void` | — | 「n장 더」를 누르면 부른다. 화면이 나머지를 받아 그 묶음의 `items` 를 바꾼다 |
| `itemHeight` | `number` | `88` | 그림 높이(px) |
| `emptyMessage` | `ReactNode` | `"이미지가 없습니다."` | 0건일 때 글이나 단추 |
| `testId` | `string` | `"image-group-list"` | 줄 `{p}-group-{id}`, 띠 `{p}-strip-{id}`, 더 보기 `{p}-more-{id}`, 0건 `{p}-empty` |

### ImageStrip

그림을 같은 높이로 늘어놓는다. 폭은 원본 비율을 따르므로 세로 사진이 잘리지 않는다. ← → 키로 옮겨 고른다.

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `items` | `ImageStripItem[]` = `{ id; src; title; width?; height?; note?; kind?; duration? }` | — | `width`·`height`(원본 크기)를 주면 그림이 오기 전에도 자리가 정해져 줄이 흔들리지 않는다. `note` 는 그림 아래쪽에 겹친다 |
| `selectedId` / `onSelect` / `onOpen` | | | `ImageGallery` 와 같다 |
| `itemHeight` | `number` | `88` | 그림 높이(px) |
| `wrap` | `boolean` | `true` | 거짓이면 한 줄로 두고 옆으로 스크롤한다 |
| `after` | `ReactNode` | — | 마지막 그림 뒤에 붙일 것 |

### ImagePreview

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `src` | `string \| null` | — | 그림 주소. 비면 `emptyMessage` |
| `alt` | `string` | `""` | 그림 설명 |
| `height` | `number` | `320` | 상자 높이(px). 그림은 비율을 지키며 안에 맞춘다 |
| `onOpen` | `() => void` | — | 주면 그림이 단추(`{p}-open`)가 된다. 보통 `ImageViewer` 를 연다 |
| `video` | `string` | — | 동영상 주소. 주면 `src` 를 대표 장면으로 두고 재생 칸(`{p}-video`)을 보인다 |
| `onPrev` / `onNext` | `() => void` | — | 주면 좌우에 앞뒤 단추(`{p}-prev`·`{p}-next`)가 생긴다 |
| `emptyMessage` / `testId` | `string` | `"이미지를 선택하세요."` / `"image-preview"` | |

### ImageViewer

거의 전체 화면 크기의 [Modal](modal.md) 이다. 원본 크기로 열리고, 끌거나 스크롤해서 옮겨 본다. 그림을 누르면 「원본 크기」와 「화면에 맞춤」이 바뀐다. X·Esc·바깥 누름으로 닫는다.

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `open` / `onClose` | `boolean` / `() => void` | — | `src` 가 비면 `open` 이어도 열리지 않는다 |
| `src` | `string \| null` | — | 원본 그림 주소. 창을 열 때만 불러온다 |
| `title` | `string` | `"이미지 크게 보기"` | 창 제목이자 그림 설명 |
| `video` | `string` | — | 동영상 주소. 주면 `src` 를 대표 장면으로 두고 재생한다 |
| `onPrev` / `onNext` | `() => void` | — | 단추와 PageUp·PageDown 키로 앞뒤 그림을 본다. 끝이면 주지 않는다(단추가 꺼진다). 보기 크기는 이어진다 |
| `position` | `string` | — | 몇 번째인지(`3 / 9`) |
| `testId` | `string` | `"image-viewer"` | 그림 칸 `{p}`(`data-mode`=`full`·`fit`), 원본 크기 글 `{p}-size` |

### ImageFileInput

| prop | 타입 | 기본 | 설명 |
|---|---|---|---|
| `value` | `readonly File[]` | — | 고른 파일(제어형) |
| `onChange` | `(next: File[]) => void` | — | 추가하거나 뺀 뒤의 전체 목록 |
| `rule` | `Partial<ImageFileRule>` = `{ accept?; maxBytes?; maxFiles? }` | png·jpg·gif·webp, 10MB, 10개 | 바꿀 것만 준다 |
| `disabled` | `boolean` | `false` | 고르기·끌어 놓기·빼기를 잠근다 |
| `buttonLabel` | `string` | `"이미지 선택"` | 동영상도 받으면 「파일 선택」처럼 바꾼다 |
| `detailOf` | `(file: File) => ReactNode` | — | 파일 이름 아래 글 |
| `stateOf` | `(file: File) => { percent?; failed? } \| undefined` | — | 올리는 동안의 진행률과 실패를 그림 위에 보인다 |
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
| 묶음이 그림을 수백 장씩 한꺼번에 받음 | 처음에는 앞의 몇 장만 받고 `count` 로 전체 장수를 알린다. 나머지는 `onMore` 때 받는다 |
| `ImageViewer` 에 축소 이미지 주소를 줌 | 「원본 크기」가 축소본 크기가 된다. 원본 주소를 준다 |

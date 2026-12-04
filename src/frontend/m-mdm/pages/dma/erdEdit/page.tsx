"use client";

/**
 * erdEdit — ERD 설계(단계 1: DB 가져오기·뷰어·추정 관계 검토). 정본: docs/superpowers/specs/2026-10-10-erd-tool-design.md,
 * 계획 docs/superpowers/plans/2026-10-10-erd-tool-stage1/. 메뉴: 용어·도메인(dma) > ERD 설계.
 */
import { ScreenFillOff } from "@dk-oasis/shared/screen-ops";
import { MdmPageLayout } from "@/shell";

import { ErdViewer } from "./ErdViewer";
import { SCREEN_ID } from "./api";
import { ERD_CSS, ERD_STYLE_HREF } from "./canvas/erd-styles";

export default function ErdEditPage() {
  return (
    <>
      {/* 화면 스타일 — 포털이 dist 의 page.css 를 싣지 않으므로 문서 head 에 한 번만 넣는다(React 19 precedence, href 로 중복 제거). */}
      <style href={ERD_STYLE_HREF} precedence="default">
        {ERD_CSS}
      </style>
      {/* 화면 제목 줄은 포털 탭 이름과 같아 숨긴다(U18, core-styles 의 .erd-page 규칙). 아래 꼬리(breadcrumb·화면 ID)는 그대로. */}
      <MdmPageLayout group="dma" screenId={SCREEN_ID} title="ERD 설계" className="erd-page">
        {/* 고치면 바로 저장되는 칸이 있어 AI 도우미가 값을 넣지 못하게 한다. */}
        <ScreenFillOff>
          <ErdViewer />
        </ScreenFillOff>
      </MdmPageLayout>
    </>
  );
}

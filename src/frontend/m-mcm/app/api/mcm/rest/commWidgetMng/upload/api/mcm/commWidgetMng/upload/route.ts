/**
 * 미디어 위젯 올리기 전용 BFF 라우트 — POST `/api/mcm/rest/commWidgetMng/upload/api/mcm/commWidgetMng/upload`
 * (widget-types/media/upload.ts MEDIA_UPLOAD_URL, 스펙 2026-10-02-widget-admin-generic §4.3·§5.2·§16.3).
 * 권한키 mcm/commwidgetmng/upload. 처리 순서와 proxy 를 거치지 않는 까닭은 lib/http/upload-route.ts 에 있다.
 */
import { uploadRoute } from "@/lib/http/upload-route";

export const POST = uploadRoute({
  moduleId: "mcm",
  backendPath: "/api/mcm/commWidgetMng/upload",
  // 서버(WidgetMediaStorage)·화면(upload.ts)과 같은 문구.
  tooBigMessage: "이미지는 10MB, 동영상은 100MB 까지 올릴 수 있습니다",
});

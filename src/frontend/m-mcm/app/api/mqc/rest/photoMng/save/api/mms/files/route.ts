/**
 * 사진 관리(m-mqc pages/qca/photoMng) 올리기 전용 BFF 라우트 — POST `/api/mqc/rest/photoMng/save/api/mms/files`.
 * 권한키 mqc/photomng/save. 받는 쪽은 미디어 관리 서버(MMS)다. 처리 순서와 proxy 를 거치지 않는 까닭은 lib/http/upload-route.ts 에 있다.
 */
import { uploadRoute } from "@/lib/http/upload-route";

export const POST = uploadRoute({
  moduleId: "mms",
  backendPath: "/api/mms/files",
  tooBigMessage: "파일 하나는 100MB 까지 올릴 수 있습니다",
});

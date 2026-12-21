# ADR-0004: BE 간 호출은 HTTP 로 하고 callActivity 로 감싼다 (카프카 미사용)

- **Status**: PROPOSED
- **Date**: 2026-12-15
- **Decision Date**: -
- **Context Tags**: cactus-core, oasis, mcm, mdm, mls, mpn, mpp, mqc, integration, http

## 쉬운 설명 (현업용 요약)

생산 프로그램이 기준정보 프로그램의 코드를 조회하는 것처럼, MES 안의 프로그램은 서로의 기능을 쓸 때가 있습니다.
지금은 이 방법이 기능마다 따로 만들어져 있어 오류 처리와 로그 모양이 모두 다릅니다.

- MES 안의 프로그램끼리는 웹 통신(HTTP)으로 직접 호출합니다. ERP·설비 같은 외부 시스템은 EAI 를 거치며 이 문서의 대상이 아닙니다.
- 업무 흐름 그림에는 「어느 프로그램의 어떤 기능」인지만 적습니다. 주소와 통신은 공통 기능이 처리합니다.
- 다른 프로그램에서 난 오류 문구가 화면에 그대로 나옵니다.
- 로그에서 요청 하나를 여러 프로그램에 걸쳐 따라갈 수 있습니다.

지금은 **조회만** 됩니다. 다른 프로그램의 실적을 바꾸는 호출과, 결과를 기다리지 않는 호출은 아래 미결 항목을 정한 뒤 만듭니다.

## Context (배경)

- BE 간 HTTP 호출이 세 곳에 따로 있다. `MdmMetaClient`(cactus-core), `JobCaller`(mcm-core), `MetaChangeSignaler`(mdm)다. 헤더·시간 제한·오류 처리가 서로 다르다.
- 업무 BPMN 에서 다른 모듈의 서비스를 호출하는 표준 방법이 없다. oasis 의 callActivity 는 같은 프로세스 안의 BPMN 만 실행한다.
- 카프카(caravan)는 저장소에 있으나 모듈 간 업무 호출에는 쓰지 않는다. 외부 시스템 연계는 EAI 가 맡는다.
- 모듈은 서로 다른 DB 사용자·트랜잭션을 쓴다. 모듈을 넘는 하나의 트랜잭션은 없다.
- 로그 태그(`service_tag`)는 프로세스 안에서만 이어져, 모듈을 넘으면 같은 요청인지 찾을 수 없다.

## Decision (결정)

- **D1**: MES 내부 BE 간 호출은 HTTP 로 `POST {base-url}/oasis/{service}/{action}` 을 부른다. 이번 프로젝트에서 카프카는 쓰지 않는다.
- **D2**: BPMN 에서는 callActivity 에 `module`·`action` 을 적는다. `module` 이 없으면 기존 동작, 자기 모듈이면 같은 프로세스, 다른 모듈이면 HTTP 다.
  oasis 소스는 고치지 않고 cactus 의 실행기 팩토리(`LocationAwareExecutorFactory`)에서 고른다.
- **D3**: 모듈 주소는 전체 주소 하나로 관리한다. 환경 변수 `{모듈}_WAS_URL` 이 기본이고 `cactus.remote.modules.{모듈}.base-url` 이 우선한다.
- **D4**: 동기 호출은 조회에만 쓴다. 재시도하지 않는다. 시간 제한은 기본 10초, 최대 45초다. 병렬 게이트웨이가 50초에 기다리기를 그만두기 때문이다.
  병렬 반복(multi-instance)에서는 다른 모듈 호출을 오류로 막는다. 실패한 항목이 오류 없이 빠지기 때문이다.
- **D5**: 결과는 로컬 callActivity 와 같은 `SubProcessResult` 로 돌려준다. 업무 오류는 대상 모듈의 코드·문구·상세를 그대로 전달한다.
  인증·권한 거절(HTTP 401·403)은 서버 설정 문제이므로 대상 모듈의 문구를 화면에 보이지 않고 `REMOTE_UNAVAILABLE` 로 바꾼다.
- **D6**: 로그 태그는 이어 붙이고(`IJ4G` → `IJ4G:K9P2`), callActivity 로 부르면 호출 모듈의 txId 를 대상 모듈 로그에 `parentTxId` 로 남긴다. 호출 깊이가 3을 넘으면 받는 쪽이 거절한다.
- **D7**: 호출 주체는 `system:{모듈}`·`SYSTEM` 이고 공유 키(`X-Client-Key`)로 인증한다. 처음 요청한 사용자는 `X-Origin-User` 로 끝까지 넘기되 로그에만 쓴다.
  인증 방식은 `RemoteCallCredentials` 빈 하나로 바꿀 수 있게 둔다.
- **D8**: 대상 모듈은 호출을 허용할 모듈과 권한키를 자기 `application.yml` 의 `cactus.security.permission-check.callers` 에 적는다. 적지 않은 호출은 403 이다([Security-Guide §6.1](../Security/Security-Guide.md)).
  action 단위로 적고 서비스 전체를 열지 않는다. 쓰기 action 을 조회로 잘못 부르는 것도 여기서 막힌다.

## 구현 상태

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 공통 호출 부품·헤더·로그 태그 | 구현 (2026-12-15) |
| 2 | 동기 조회 callActivity | 구현 (2026-12-15). 업무 BPMN 적용은 아직 없다 |
| 3 | 비동기 호출(`wait=false`, 송수신 테이블) | 미착수. 적으면 오류 |
| 4 | 동기 실적 처리(`mode=write`, `cancelAction`) | 미착수. 적으면 오류 |

## Open Questions

- **Q1 원 사용자의 권한·감사**: 대상 모듈의 생성자·수정자를 `system:{모듈}` 로 둘지 원 사용자로 둘지. 4단계 전에 정한다.
- **Q2 모듈 인증**: 공유 키 하나로 둘지, 모듈별 키나 서명 토큰을 쓸지. 지금은 키를 가진 쪽이 어떤 모듈로도 자칭할 수 있다.
- **Q3 비동기 재전송 횟수와 송수신 이력 보관 기간**. 3단계 전에 정한다.
- **Q4 mcm 호출 허용**: 시스템 호출자가 mcm 의 어떤 action 을 부를 수 있게 할지. mcm 조회가 필요해질 때 정한다.

## Consequences (결과)

- 좋아지는 점
  - 서버 주소가 바뀌어도 BPMN 을 고치지 않는다. 환경 변수만 바꾼다.
  - 시간 제한·오류 코드·로그가 한 가지로 통일된다.
- 감수할 점
  - 대상 모듈은 자기 트랜잭션으로 커밋한다. 호출한 쪽이 롤백해도 되돌아가지 않는다. `mode` 는 BPMN 작성자의 선언이며, 대상 action 이 실제로 조회만 하는지 cactus 가 확인하지 않는다.
  - 호출하는 동안 호출한 쪽의 DB 커넥션을 잡고 있다. 긴 시간 제한을 쓰지 않는다.
  - 값이 JSON 을 거치므로 형이 로컬 호출과 다를 수 있다. 날짜는 문자열이 되고, DTO 는 보낼 수 없다. 차이 표는 사용법 문서에 둔다.
  - 서비스를 다른 모듈로 옮기면 `module` 을 바꾸는 것만으로 끝나지 않는다. 입력 선언·오류 처리·값의 형을 다시 확인한다.
  - 대상 모듈의 예외 클래스는 전달되지 않는다. Error Boundary Event 는 `RemoteServiceException` 계열을 지정해야 한다.
  - 병렬 게이트웨이는 분기 안의 예외를 무시한다(기존 엔진 동작). 실패하면 안 되는 조회를 병렬로 부르지 않는다.
  - **mcm 은 아직 호출 대상이 될 수 없다.** 계정 상태 필터가 등록된 시스템 호출자만 받고, 뒤의 화면 권한 필터에도 시스템 호출자 예외가 없다. mcm 조회가 필요하면 호출자별 허용 action 목록을 먼저 만든다(Q4).
  - 호출을 새로 만들면 대상 모듈의 설정(D8)도 고쳐 다시 배포한다.
  - 대상 모듈을 먼저 배포한다. 예전 cactus-core 는 `params` 의 Map·단일 값 목록을 받지 못한다.
  - 업무 구현이 다른 모듈의 action 이름·응답 모양에 의존한다. 그 action 을 바꿀 때 호출하는 BPMN 을 함께 확인한다.

## Alternatives Considered (대안)

- **카프카로 통일**: 조회 결과를 바로 받을 수 없고 운영할 서버가 늘어난다. 외부 연계는 EAI 가 맡아 쓸 곳이 없다.
- **serviceTask 에서 자바로 HTTP 호출**: BPMN 에 호출 대상이 드러나지 않고 화면마다 오류 처리가 달라진다.
- **oasis 엔진 수정**: 엔진은 외부에서 들여온 소스라 고치지 않는다. 팩토리 교체로 충분하다.
- **다른 모듈의 테이블 직접 조회**: 모듈 경계가 사라지고 테이블 변경이 다른 모듈을 멈추게 한다.

## Trigger (PROPOSED 인 경우만)

다음이 모두 되면 ACCEPTED 로 바꾼다.

1. MES 팀이 D1-D8 을 확인한다.
2. 실제 업무 BPMN 한 건(mpp → mdm 조회)이 개발 서버에서 동작한다.

## References

- 분석·실행 계획(Claude Doc): https://claude.ai/artifact/LFb8i7pp3vUGwfWnXkpmhN
- 사용법: [`subservice-playbook.md`](../../../.claude/skills/oasis-project-support/references/subservice-playbook.md)
- 구현: `src/backend/cactus-core/src/main/java/com/dongkuk/dmes/cactus/remote/`
- 주소 관리 방안: [`docs/idea.md`](../../idea.md) 「모듈 주소 관리」

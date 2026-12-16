# Sub-Service / Sub-Process / Call Activity Playbook

이 문서는 BPMN 흐름을 다른 흐름으로 위임하는 세 가지 수단(`subProcess`, `callActivity`, sub-service 호출) 의 차이와 OASIS 에서 가장 흔히 발생하는 디버깅 포인트를 정리한 가이드다. 권위 있는 정의는 `references/upstream/Sub-Process.md` 와 `references/upstream/미작성 카테고리/How-to Guides/Call SubProcess.md` / `Call SubService.md` 를 참고. 운영 적용 사례는 `real-project-patterns.md` 7 번 절과 `examples/services/state_router_subprocess.bpmn` / `multi_action_screen.bpmn` 을 본다.

## 세 가지 수단 한 줄 비교

- **subProcess (inline)**: 같은 BPMN 파일 안의 박스로 그려진 하위 흐름. 호출자의 컨텍스트를 그대로 공유한다.
- **callActivity (offline)**: 별도 BPMN 파일 / process ID 를 호출. `calledElement` 속성으로 대상 process 를 지정.
- **sub-service**: 다른 service 를 ServiceStarter 로 별도 호출. 트랜잭션 / 컨텍스트가 분리될 수 있다.

## subProcess (inline)

```xml
<bpmn:subProcess id="loop" name="loop">
  <bpmn:multiInstanceLoopCharacteristics isSequential="true" camunda:collection="ids" />
  ...
</bpmn:subProcess>
```

핵심 규칙:
- 호출자의 service context 를 그대로 공유한다.
- `multiInstanceLoopCharacteristics` 와 결합하면 “리스트 한 건씩 반복 처리” 패턴이 된다 (가장 흔함).
- `camunda:collection` 의 각 원소가 자식 컨텍스트의 변수로 풀린다. `elementVariable` 미지정 시 맵의 키가 그대로 자식 변수가 된다.

## callActivity (offline)

```xml
<bpmn:callActivity id="callRunCancel"
                   name="dispatch run-cancel event"
                   calledElement="state_router">
  <bpmn:extensionElements>
    <camunda:inputOutput>
      <camunda:inputParameter name="eventName">runCancel</camunda:inputParameter>
    </camunda:inputOutput>
  </bpmn:extensionElements>
</bpmn:callActivity>
```

```xml
<!-- callee BPMN: process 레벨 input 선언 -->
<bpmn:process id="state_router" isExecutable="true">
  <bpmn:extensionElements>
    <camunda:properties>
      <camunda:property name="input" value="itemId" />
    </camunda:properties>
  </bpmn:extensionElements>
  ...
</bpmn:process>
```

핵심 규칙:
- `calledElement` 값은 호출 가능한 process 의 ID 와 일치해야 한다 (파일명이 아니라 `<bpmn:process id="...">` 의 id).
- callee 의 process 레벨에 선언된 `input` alias 만 호출자 컨텍스트에서 자동으로 챙겨진다.
- 추가 인자는 `<camunda:inputParameter>` 로 명시 주입.
- `multiInstanceLoopCharacteristics` 를 callActivity 에 붙이면 “리스트 항목마다 같은 sub-process 를 호출” 패턴이 된다.

## callActivity 로 다른 BE 의 서비스 호출 (cactus 확장, ADR 0004)

`module` 속성을 적으면 cactus 가 실행 위치를 고른다. 정본은 `docs/guide/adr/0004-be-to-be-http-call.md`, 구현은 `cactus-core` 의 `com.dongkuk.dmes.cactus.remote` 다. oasis 엔진 자체에는 없는 속성이다.

| `module` | 실행 |
| --- | --- |
| 없음 | 기존 callActivity (같은 프로세스) |
| 자기 모듈 | 같은 프로세스. `action` 을 callee 입력으로 넘긴다 |
| 다른 모듈 | `POST {모듈}_WAS_URL/oasis/{calledElement}/{action}` |

```xml
<bpmn:callActivity id="callCode" name="코드 조회" calledElement="codeMng">
  <bpmn:extensionElements>
    <camunda:properties>
      <camunda:property name="module" value="mdm" />
      <camunda:property name="action" value="search" />
      <camunda:property name="timeout" value="5" />
      <camunda:property name="input" value="plant -&#62; plantCd,rows -&#62; items" />
      <camunda:property name="output" value="codeResult" />
    </camunda:properties>
  </bpmn:extensionElements>
</bpmn:callActivity>
```

| 속성 | 규칙 |
| --- | --- |
| `action` | `module` 을 쓰면 필수. URL 로만 보낸다 |
| `timeout` | 초, 1-45. 없으면 `cactus.remote.read-timeout`(10초) |
| `mode` | `read` 만 된다. `write`·`cancelAction` 은 오류 |
| `wait` | `true` 만 된다. `false`(비동기)는 오류 |
| `serviceDto`·`createNewService` | 다른 모듈 호출에서는 쓸 수 없다 |

- 입력: 행 목록(`List<Map>`)과 빈 목록은 `grids`, 나머지는 `params` 로 간다. 날짜는 ISO 문자열이 된다. DTO 는 오류다. 값이 null 인 항목은 키째 빠진다.
- callee 의 process 레벨 `input` 선언은 다른 서버에 있어 자동으로 챙기지 않는다. 필요한 값을 모두 callActivity 의 `input` 에 적는다.
- 결과: 로컬 callActivity 와 같은 `SubProcessResult` 다. 다음 태스크에서 `codeResult['list'] -> list`, 반복 실행에서 collection `codeResult['list']` 로 꺼낸다. `codeResult.list` 는 안 된다.
- 오류: 대상 모듈의 코드·문구·상세가 화면까지 그대로 간다. Error Boundary Event 는 대상 모듈의 예외 클래스를 알 수 없으므로 `com.dongkuk.dmes.cactus.remote.RemoteServiceException`(연결 실패 `RemoteUnavailableException`, 시간 초과 `RemoteTimeoutException`)을 지정한다.
- 트랜잭션: 대상 모듈은 자기 트랜잭션으로 커밋한다. 호출한 쪽이 롤백해도 되돌아가지 않으므로 조회에만 쓴다.
- 병렬 반복(`isSequential="false"`): 다른 모듈 호출에서는 오류다. 엔진이 실패한 항목을 오류 없이 빼기 때문이다. 순차 반복을 쓴다.
- 병렬 게이트웨이: 바로 뒤에는 subProcess 만 올 수 있다. 또한 엔진이 분기 안의 예외를 무시하므로 원격 오류가 화면에 나오지 않는다. 실패하면 안 되는 조회는 병렬로 부르지 않는다.
- 호출 허용 등록: 대상 모듈의 `application.yml` 에 호출 모듈과 권한키를 적는다. 빠뜨리면 대상 모듈이 403 으로 거절하고 화면에는 `REMOTE_UNAVAILABLE` 이 나온다. 대상 모듈 로그의 `[permission-check] 403 … permKey=…` 에 나온 값을 적으면 된다. `keys` 는 앞부분 비교이므로 action 까지 적는다.

```yaml
# mdm/api/src/main/resources/application.yml — mpp 가 mdm 의 codeMng/search 를 부를 때
cactus:
  security:
    permission-check:
      callers:
        - { names: ["system:mpp"], role: SYSTEM, keys: [mdm/codemng/search] }
```

- 대상 제한: mcm 은 아직 부를 수 없다(권한 필터가 시스템 호출자를 거절한다). ADR 0004 Q4.
- 자기 모듈 호출과의 차이: 자기 모듈이면 callee 의 원래 예외가 그대로 나오므로 `RemoteServiceException` 경계 이벤트로 잡히지 않는다. 또 callee 가 호출한 서비스의 입력까지 볼 수 있어 `input` 에서 빠뜨린 값이 드러나지 않는다.

값의 형 차이 (JSON 을 거치기 때문):

| 값 | 다른 모듈 호출에서 |
| --- | --- |
| 정수인 `BigDecimal` 결과 | `Integer` 로 올 수 있다. `(BigDecimal) row.get("qty")` 대신 `Number` 로 받는다 |
| 소수 입력 | callee 는 화면 요청과 같이 `Double` 로 읽는다 |
| 날짜·시각 | 문자열. 보내는 값은 시간대 없는 서버 시각, 돌아오는 `Timestamp` 는 시간대가 붙은 값일 수 있다. 앞 호출의 날짜를 다음 호출에 넘길 때는 SQL `TO_CHAR` 로 형식을 정해 둔다 |
| 단일 값 목록 `["A","B"]` 결과 | `[{"value":"A"},{"value":"B"}]` (화면 응답과 같은 모양). null 항목은 빠진다 |
| null 입력 | 키째 빠진다. callee 태스크가 그 키를 `input` 에 선언했으면 `is not present in the context` 오류다 |
| `Clob`·`Blob` 이 든 행 | 오류. 필요한 컬럼만 담아 보낸다 |

- 시험: `RemoteCallActivityTest` + `src/test/resources/cactus-remote-call/*.bpmn`.

## subProcess vs callActivity 결정 기준

- 같은 흐름이 **이 BPMN 한 곳에서만** 쓰이고 그래프가 단순하면 → `subProcess` (inline)
- 같은 흐름이 **여러 BPMN 에서 재사용** 된다면 → `callActivity` (offline) 로 추출
- “상태 천이 액터(actor)” 같은 도메인 공용 처리 → 거의 항상 별도 BPMN + callActivity
- 단, 새 `.bpmn` 파일 추가 / 구조 편집은 `bpmn-skill` 에 위임. 이 스킬은 OASIS 속성과 흐름 의미만 책임.

## sub-service 호출

OASIS 안에서 다른 service 를 부르는 패턴은 보통 일반 Java task 가 `ServiceStarter#start(...)` 를 직접 호출하는 형태다. 자식 service 는 별도의 service result / 별도의 트랜잭션 시작점을 가질 수 있다.

핵심 규칙:
- 자식 service 가 자체 트랜잭션 매니저를 갖는지 호출자 트랜잭션을 따르는지 의도적으로 결정한다.
- 자식의 `ServiceResult` 가 정상이면 호출자 흐름 계속, 실패면 호출자에서 어떻게 다룰지 (예외 변환, 재시도, 무시) 명시.

## 트랜잭션 / 컨텍스트 전파 요약

| 수단 | 트랜잭션 | 변수 컨텍스트 |
| --- | --- | --- |
| subProcess (inline) | 그대로 공유 | 그대로 공유 (multi-instance 안에서는 원소 변수가 자식에만 보임) |
| callActivity | 그대로 공유 (별도 `tx` 미지정 시) | callee process 의 `input` 만 자동 매핑, 나머지는 명시 주입 |
| sub-service | 별도일 수 있음 (구현에 따라) | 별도 service context (호출자 변수 자동 전달 안 됨, 인자로 명시) |

## 어떤 테스트를 먼저 볼지 정하는 기준

- multi-instance loop 안의 변수 가시성 / SQL 바인딩이 핵심
  - `examples/services/mybatis_select_and_loop.bpmn` 패턴 (subProcess + collection-only)
- 같은 자식 BPMN 을 여러 분기에서 재사용
  - `multi_action_screen.bpmn` → `state_router_subprocess.bpmn` 호출 패턴
- callee 의 `input` alias 가 호출자 변수와 매칭되는지
  - `state_router_subprocess.bpmn` 의 process 레벨 `input="itemId"` + 호출자가 `itemId` 를 갖고 있는지 확인

## 디버깅 체크리스트

1. `calledElement` 가 가리키는 process ID 가 실제 존재하는가? 파일명과 process id 가 다를 수 있다.
2. callee 의 process 레벨 `input` 에 선언된 변수가 호출자 컨텍스트에 있는가? 없으면 `<camunda:inputParameter>` 로 명시 주입 필요.
3. multi-instance 안인가 밖인가? 안이라면 element 변수 이름이 callee 의 input 이름과 일치하는지 확인.
4. callee 가 던진 예외가 호출자까지 전파되어 BPMN 전체 트랜잭션을 rollback 하지는 않는가? (의도가 아니라면 boundary event 또는 별도 sub-service 분리 검토)
5. multi-instance + callActivity 조합에서 `isSequential="true"` 인지 (운영 사례 99%) 확인 — 병렬은 트랜잭션 / DB 충돌 위험.
6. callee 의 `output` alias 가 호출자 컨텍스트로 어떻게 돌아오는지 (callActivity 의 `<camunda:outputParameter>` 매핑 또는 callee 의 process 레벨 `output` 선언) 확인.

## 자주 인용할 대표 샘플

- inline subProcess + multi-instance + 자식 SQL/Java
  - `examples/services/mybatis_select_and_loop.bpmn`
  - `real-project-patterns.md` 6 번 절 (a)
- offline callActivity + multi-instance + 리터럴 input
  - `examples/services/multi_action_screen.bpmn` 의 `callRun` (collection=`orderIds`, event=`run`)
- 호출자 ↔ callee 분리: 같은 callee 를 여러 분기에서 다른 input 으로 재사용
  - `multi_action_screen.bpmn` → `state_router_subprocess.bpmn` (다양한 `eventName` 값으로 호출)
- 권위 정의 / 사용법
  - `upstream/Sub-Process.md`
  - `upstream/미작성 카테고리/How-to Guides/Call SubProcess.md`
  - `upstream/미작성 카테고리/How-to Guides/Call SubService.md`
  - `upstream/Properties.md` 의 `input`, `output` 절

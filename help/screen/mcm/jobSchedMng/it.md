---
이름: 예약 작업 처리기·BPMN 만들기
설명: 예약 작업이 실행할 처리기와 BPMN 서비스를 만드는 방법을 설명합니다
---

# 예약 작업 처리기·BPMN 만들기

예약 작업 관리 화면에서 선택할 수 있는 실행 대상을 코드로 만드는 개발자용 안내서입니다.
화면 사용법은 「사용 방법」 탭에 있습니다. 클래스 이름, 칸 이름, 메시지 문구는 구현 코드에서 확인한 내용만 기재했습니다.

## 한눈에 보기

| 만들려는 것 | 방법 | 화면에서 선택하는 유형 |
|---|---|---|
| Java 로 작성한 집계나 정리 | `ScheduledJob` 처리기(람다는 `SimpleScheduledJob`) | 코드 실행 |
| 여러 단계를 엮은 업무 | 사용자 BPMN 서비스 | 서비스 실행 |
| 사용자 BPMN 안에서 SQL 이나 수집을 한 단계로 | 내장 서비스(`jobQuery`, `jobCollect`, `jobCode`)를 서브서비스로 호출 | 서비스 실행 |

- 작업 정의의 핵심은 서비스 ID 와 입력입니다. 코드 실행, 쿼리 실행, 수집은 각각 내장 서비스 `jobCode`, `jobQuery`, `jobCollect` 를 호출합니다. 서비스 실행은 사용자가 만든 BPMN 을 호출합니다.
- 어떤 방법이든 실행 이력(`TB_MCM_JOB_RUN`)은 실행 진입점이 가장 바깥에서 한 번만 기록합니다. 처리기와 BPMN 은 이력을 기록하지 않습니다.

## 전체 구조

```mermaid
flowchart TD
  T["MCM 트리거<br/>매분 0초"] --> J["BPMN jobDispatch<br/>선점 후 RUN 기록 커밋"]
  J --> H["모듈 서버<br/>POST /internal/job/run"]
  H --> A["접수 202<br/>실행 풀에 넣음"]
  A --> D["예약 실행 진입점<br/>JobRunDispatcher"]
  D --> S["대상 서비스 실행<br/>jobCode, jobQuery, jobCollect, 사용자 BPMN"]
  S --> W["JobRunResultWriter<br/>OK, FAIL, TIMEOUT 갱신"]
```

| 단계 | 담당 | 내용 |
|---|---|---|
| 판정과 선점 | MCM 서버만 | 매분 지금 실행할 작업을 찾고, 한 서버가 행 잠금으로 선점합니다 |
| 호출 | MCM 서버 | 작업에 지정한 모듈 서버의 `/internal/job/run` 으로 요청을 전송합니다. 요청 본문에는 서비스 ID, 변수 확정값, 시간 초과가 포함됩니다 |
| 접수 | 모듈 서버 | 중복, 처리기 유무, 실행 풀 여유를 확인한 뒤 실행 완료를 기다리지 않고 바로 응답합니다. 접수하면 202, 같은 runId 를 이미 접수했으면 200(`duplicate`), 같은 서버에서 같은 작업이 실행 중이면 409, 풀이 가득 차면 503 입니다 |
| 실행 | 모듈 서버 | 진입점이 대상 서비스를 자체 트랜잭션에서 실행하고 시간 초과를 감시합니다 |
| 결과 | 모듈 서버 | 진입점이 실행 이력의 RUN 행을 모듈 DB 연결로 직접 갱신합니다 |

- 모듈은 작업 목록을 보관하지 않고 일정도 판정하지 않습니다. 실행 요청을 받으면 실행만 합니다.
- `/internal/job/run` 은 MCM 의 시스템 호출(`system:mcm`)만 허용합니다. 사용자 요청과 사용자 토큰은 403 으로 거절합니다.

## 코드 처리기 만들기

코드 실행 유형은 `ScheduledJob` 빈으로 등록된 처리기만 실행합니다. 화면에서 임의의 클래스나 메서드 이름을 입력받지 않습니다.

### ScheduledJob 인터페이스

```java
public interface ScheduledJob {
    String id();                       // 처리기 ID, 예: "mcm.screenUsageRollup"
    JobModule module();                // 모듈 키, 예: JobModule.MCM
    String name();
    default String defaultCron() { return null; }   // 있으면 기동 때 같은 ID 의 작업으로 자동 등록
    default List<JobVar> defaultVars() { return List.of(); }
    default Duration defaultTimeout() { return Duration.ofMinutes(30); }
    int run(JobContext ctx);           // 처리 건수. 실패는 예외
}
```

| 멤버 | 규칙 |
|---|---|
| `id()` | `[A-Za-z0-9_.-]{1,60}`. 관례는 `모듈소문자.이름`입니다. 형식이 틀리면 ERROR 로그를 남기고 등록하지 않습니다. 같은 모듈 안에서 중복되면 `예약 작업 처리기 id 가 겹칩니다` 로 앱 기동이 실패합니다 |
| `module()` | 이 처리기가 있는 모듈. 앱의 모듈 키와 같을 때만 등록하고 실행합니다 |
| `name()` | 화면의 처리기 목록과 자동 생성 작업의 작업명으로 사용됩니다 |
| `defaultCron()` | crontab 5칸 식. 비우면 작업을 자동으로 생성하지 않습니다. 이때는 사용자가 화면에서 처리기를 선택해 일정을 정합니다. 형식이 틀리면 ERROR 로그를 남기고 등록하지 않습니다 |
| `defaultVars()` | 기본 변수 목록. 이름과 형식은 코드가 정하고, 화면에서는 값만 변경합니다 |
| `defaultTimeout()` | 기본 시간 초과. 생략하면 30분입니다 |
| `run(ctx)` | 처리 건수를 반환합니다. 실패하면 예외를 발생시킵니다 |

### JobContext

`run` 이 받는 문맥입니다. 변수는 MCM 이 선점할 때 확정한 값입니다.

| 필드 | 내용 |
|---|---|
| `jobId()` | 작업 ID |
| `runId()` | 이번 실행의 ID(UUID) |
| `vars()` | 변수 이름과 확정값 |
| `schedAt()` | 이 회차의 예정 시각 |
| `manual()` | 「지금 실행」이면 true |

### 등록 예: SimpleScheduledJob

기존 서비스의 공개 메서드를 코드 작업으로 노출할 때는 람다로 만드는 `SimpleScheduledJob` 을 사용하면 편리합니다.

- 기존 클래스는 `ScheduledJob` 을 구현하지 않고, 코드도 수정하지 않습니다.
- 설정 클래스의 `@Bean` 메서드가 그 클래스를 주입받아, 공개 메서드를 호출하는 처리기 빈을 하나 더 만듭니다.
- 아래 `mcm.screenUsageRollup` 이 그 예(`JobServerConfig`)입니다. `ScreenUsageRollup` 은 일반 서비스 클래스이고, 처리기 빈이 `rollup()` 을 호출합니다.
- 이 클래스에 있던 `@Scheduled` 는 제거되었고, 일정은 DB 의 작업 정의가 정합니다.

```java
/** 화면 사용 일별 집계 — 기존 {@code ScreenUsageRollup#rollup()} 을 그대로 부른다. 건수는 집계한 일수. */
@Bean
public ScheduledJob mcmScreenUsageRollup(ObjectProvider<ScreenUsageRollup> rollup) {
    return new SimpleScheduledJob("mcm.screenUsageRollup", JobModule.MCM, "화면 사용 일별 집계", "0 2 * * *", Duration.ofMinutes(30),
            ctx -> rollup.getObject().rollup().days());
}
```

생성자 인자는 처리기 ID, 모듈, 이름, 기본 crontab, 시간 초과, 본문 순서입니다. 변수가 있으면 시간 초과 뒤에 `List<JobVar>` 를 추가로 받는 생성자를 사용합니다. 같은 방식으로 `mcm.revokedTokenPurge`(만료 토큰 정리), `mcm.collectPurge`, `mcm.jobRunPurge`, `mcm.jobRunSweep` 도 등록되어 있습니다.

다른 모듈에 처리기를 추가할 때도 그 모듈의 설정 클래스에 `@Bean` 으로 `ScheduledJob` 을 등록하기만 하면 됩니다. 아래는 설명용 가상 예시이며, 실제로 등록된 처리기가 아닙니다.

```java
@Bean
public ScheduledJob mdmTermCleanup(TermCleaner cleaner) {
    return new SimpleScheduledJob("mdm.termCleanup", JobModule.MDM, "용어 임시 데이터 정리", "20 3 * * *", Duration.ofMinutes(10),
            ctx -> cleaner.cleanup());
}
```

클래스를 직접 구현해도 됩니다. `id()`, `module()`, `name()`, `run()` 만 구현하면 되고, 나머지는 기본 구현이 있습니다.

### 처리기를 만들 때의 규칙

- 같은 회차가 중복 실행되거나 시간 초과 후 다시 실행되어도 결과가 같도록(멱등) 만듭니다. 시간 초과로 기록된 작업도 다음 회차 실행을 막지 않습니다.
- 실패하면 예외를 발생시킵니다. 예외 메시지는 실행 이력에 `USER_ERROR: 문구`(사용자용 예외) 또는 `SYSTEM_ERROR: 예외 종류`로 기록됩니다. SQL 원문, 주소, 인증값이 메시지에 포함되지 않게 합니다.
- 처리기 안에서 오래 걸리는 SQL 을 실행하면 쿼리 시간 초과를 설정하는 것이 좋습니다. 자세한 내용은 「시간 초과」 장을 참고하세요.
- `run` 이 반환한 값이 실행 이력의 건수가 됩니다.

## 모듈 키와 기동 때 등록

- 앱의 모듈 키는 설정 `dmes.job.module` 입니다. 비어 있으면 `spring.application.name` 의 첫 `-` 앞부분을 대문자로 변환해 사용합니다.
- 모듈을 판정할 수 없으면 `예약 작업 모듈을 판정할 수 없습니다` 오류로 앱 기동이 실패합니다. 앱 이름 규칙에 맞지 않는 앱은 `dmes.job.module` 을 MCM, MDM, MPP, MLS, MQC, MPN 중 하나로 지정합니다.
- 모듈 앱이 기동을 마치면(`ApplicationReadyEvent`) 자기 모듈의 `ScheduledJob` 빈을 모두 DB 에 직접 등록합니다. 등록 코드는 `JobHandlerRegistrar` 한 곳에 있습니다.

| 대상 | 동작 |
|---|---|
| `TB_MCM_JOB_HANDLER` | 처리기마다 MERGE 합니다. 이름, 기본 일정, 기본 변수와 마지막 등록 시각(`SEEN_AT`)을 갱신합니다. 화면의 처리기 목록과 「코드 없음」 배지가 이 표를 조회합니다 |
| `TB_MCM_JOB_DEF` | `defaultCron()` 이 있는 처리기만 같은 ID 의 코드 작업(출처 CODE, 서비스 `jobCode`)을 **없을 때만** 생성합니다. 화면에서 변경한 일정과 사용 여부는 덮어쓰지 않습니다. 두 서버가 동시에 기동해도 행은 하나만 생깁니다 |

- 등록에 실패하면(표 없음, 권한, DB 순간 오류) WARN 을 한 번 기록하고 1분 후 한 번 더 시도합니다. 앱 기동은 실패하지 않습니다.
- MCM 이 꺼져 있어도 모듈 앱은 기동에 실패하지 않습니다. 모듈은 MCM 과 HTTP 로 통신하지 않고 DB 만 사용합니다.
- `SEEN_AT` 이 7일 넘게 갱신되지 않은 처리기의 작업은 화면에 「코드 없음」으로 표시되고, 「지금 실행」을 할 수 없습니다.
- 처리기가 없는 서버가 요청을 받으면 접수 단계에서 404 `JOB_HANDLER_NOT_FOUND` 로 응답하고, 이력에 `처리기 없음` 이 기록됩니다.
- `dmes.job.agent.enabled=false` 인 앱과, 사용할 DataSource 를 정하지 못해 진입점이 없는 앱은 `/internal/job/run` 요청에 404(`JOB_AGENT_UNAVAILABLE`)로 응답합니다. 이력에는 `모듈 호출 실패(HTTP 404)` 가 기록됩니다. 요청의 모듈이 앱의 모듈 키와 다르면 400 으로 응답하고, 이력에는 `모듈 호출 실패(HTTP 400)` 가 기록됩니다.
- 코드 작업이 생성된 뒤 `defaultCron()` 을 코드에서 변경해도 기존 작업의 일정은 바뀌지 않습니다. 일정의 정본은 DB 입니다.

## 사용자 BPMN 만들기

서비스 실행 유형은 이미 만들어진 BPMN 서비스를 서비스 ID 와 Action 으로 호출합니다.

- BPMN 파일은 각 모듈 api 의 클래스패스(`src/backend/모듈/api/src/main/resources/services/**/*.bpmn`)에 둡니다. 코드와 함께 배포되며, 실행 중에 수정하는 방법은 없습니다.
- 서비스 ID 는 그 BPMN 서비스를 화면에서 호출할 때 사용하는 ID 와 같습니다(예: `jobSchedMng` 서비스는 `/api/mcm/oasis/jobSchedMng/{action}` 으로 호출합니다).
- 진입점이 서비스에 전달하는 입력은 `action` 과 변수 표의 변수 확정값입니다. 변수 이름이 서비스의 입력 파라미터 이름입니다.
- 서비스가 출력 `jobItemCnt` 에 숫자를 넣으면 그 값이 실행 이력의 건수가 됩니다. 내장 서비스를 호출했다면 내장 서비스가 누적한 건수를 우선합니다.
- 서비스 실행(BPMN) 작업을 새로 저장하거나 모듈·서비스 ID·Action 을 바꾸면, MCM 이 그 모듈의 `POST /internal/job/service` 로 서비스가 있는지 확인합니다(`JobSchedMngService.requireService` → `JobCaller.probe` → `JobServiceLookup.find`). MCM 자신의 서비스는 HTTP 없이 확인합니다.
  - 없는 서비스와 없는 Action 은 거절합니다. BPMN 에서 Action 목록을 알 수 없으면(게이트웨이 분기 이름이 없으면) 서비스만 확인합니다.
  - 모듈이 응답하지 않거나, 이 확인 기능이 없는 이전 버전이면(404) `서비스가 있는지 확인하지 못했습니다` 로 거절합니다.
  - 일정·변수만 바꾸는 저장은 확인하지 않습니다. 모듈이 꺼져 있어도 일정을 바꿀 수 있습니다.
- 서비스 ID 로 `jobCode`, `jobQuery`, `jobCollect`, `jobAgent`(내장), `jobDispatch`(판정)는 서비스 실행 유형으로 등록할 수 없습니다.
- BPMN 서비스는 자체 트랜잭션에서 실행되고, 정상 종료하면 커밋됩니다.

## 내장 서비스를 서브서비스로 엮기

OASIS 에서는 서비스가 다른 서비스를 함수처럼 호출할 수 있습니다. 사용자 BPMN 이 내장 서비스를 여러 번 연결해 호출할 때, 호출마다 다른 문장이나 원천을 지정할 수 있습니다.

### 내장 서비스와 입력

| 서비스 | 입력 | 작업 | 건수 |
|---|---|---|---|
| `jobCode` | `handlerId`(처리기 ID) | 그 `ScheduledJob` 빈의 `run` 을 실행합니다 | 처리기가 반환한 수 |
| `jobQuery` | `sql`(DML 한 문장 또는 `BEGIN 프로시저(…); END;`) | 그 모듈 기본 DB 에서 서비스 트랜잭션 안에 실행합니다 | DML 은 영향받은 행 수, 프로시저는 0 |
| `jobCollect` | `source`(`kind` 가 sql, http 인 객체. http 는 선택 키 `retryTransient`), `save`(기본 true) | 원천에서 값을 조회해 범위에 보관합니다. 저장은 진입점이 결과 갱신 시 합니다 | 조회한 항목 수 |

- 입력을 서비스 입력 파라미터로 전달하면 그 값을, 전달하지 않으면 작업 정의의 설정(쿼리 실행 작업의 `sql`, 수집 작업의 `source`)을 사용합니다.
- 변수 값은 항상 작업의 변수에서 가져옵니다. `jobQuery` 의 SQL 안 `:이름` 은 변수 표에 있는 이름이어야 하고, 없으면 `변수 :이름 의 값이 없습니다` 로 실패합니다.
- `jobCollect` 의 HTTP 원천 주소는 `{{이름}}` 자리에 작업 변수 값을 채웁니다(`HttpUrlTemplate`). 경로와 쿼리에만 사용할 수 있고, 값은 퍼센트 인코딩됩니다. 경로 자리 값에 `/`, `\`, `%`, `..` 가 있으면 거절합니다. 같은 이름의 작업 변수가 없으면 `today`, `yesterday`, `monthStart`, `now` 를 사용합니다. 정의되지 않은 변수는 실행을 거절합니다(메시지에 주소 원문을 포함하지 않습니다). **인증값(API 키 등)은 작업 변수로 두지 마십시오.** 변수 확정값은 실행 이력 `VARS_JSON` 에 기록됩니다.
- `jobCollect` 의 HTTP 원천 설정 키 `retryTransient`(불리언, 선택): `true` 면 일시 오류일 때 **한 번만** 다시 호출합니다(`HttpCollectSource`). 키가 없거나 `null` 이면 꺼짐이고, 불리언이 아니면 저장 시 거절합니다. 화면의 새 작업은 켠 상태로 시작합니다.
  - 재시도 대상은 `TransientFailure` 로 분류합니다: HTTP 503·502·504·429, `ResourceAccessException`(연결/읽기 시간 초과·연결 거부·끊김). HTTP 500, 나머지 4xx, 3xx, 응답 내용 오류, 허용 호스트·주소 검사 거절은 `CollectException` 이므로 재시도하지 않습니다.
  - 대기는 3000ms + 0-1000ms 무작위입니다. 429·503 의 `Retry-After`(정수 초)는 10000ms 까지 따르고, 넘으면 재시도하지 않습니다. 재시도 직전에 `JobRunScope.deadline()` 까지 남은 시간이 대기 + 8000ms(연결 3초 + 읽기 5초)보다 적으면 재시도하지 않습니다. 대기 중 인터럽트되면(시간 초과 감시) `수집이 중단되었습니다.` 로 종료하고 인터럽트 표시를 복원합니다.
  - 안전: 요청은 GET 뿐이므로 멱등입니다. 호스트·주소 검사는 처음 한 번만 합니다(재시도는 같은 주소로 다시 연결합니다).
  - 이력 메시지: 재시도 후에도 실패하면 실패 문구 뒤에 `(일시 오류 재시도 1회 후에도 실패)` 가 붙습니다. 재시도로 성공하면 `JobRunScope.note(String)` 에 `일시 오류(HTTP 503) 후 재시도 1회로 성공` 을 기록하고, 진입점(`JobRunDispatcher.judge`)이 **성공한 실행에만** 이 값을 이력 MSG 에 저장합니다. note 와 실패 문구가 함께 있으면 실패 문구만 저장합니다.
  - 작업 단위 재시도(고급 설정 `retry`, 분 단위로 시도 전체를 다시 제출)와는 별개의 계층입니다. 둘을 함께 켜면 외부 호출 수는 (1 + retry.count) × 2 번까지 늘 수 있습니다.
- SQL 은 실행할 때마다 화면의 쿼리 실행과 같은 검사를 거칩니다. 허용·거절되는 문장은 「사용 방법」 탭의 쿼리 실행 설명을 참고하세요.
- 건수는 내장 서비스를 호출할 때마다 누적됩니다. 진입점이 마지막에 그 합계를 이력에 기록합니다.

### BPMN 예

사용자 BPMN 이 내장 서비스 `jobQuery` 를 문장마다 한 번씩 호출하는 예입니다. 서브서비스를 호출할 때는 `callActivity` 의 `calledElement` 에 서비스 ID 를 지정하고, 입력은 `inputParameter` 로 전달합니다.

```xml
<bpmn:callActivity id="callFirst" name="첫 문장" calledElement="jobQuery">
  <bpmn:extensionElements>
    <camunda:inputOutput>
      <camunda:inputParameter name="sql">UPDATE TB_XXX SET STATUS = 'C' WHERE BASE_DT = :baseDt</camunda:inputParameter>
    </camunda:inputOutput>
  </bpmn:extensionElements>
  <bpmn:incoming>flow_1</bpmn:incoming>
  <bpmn:outgoing>flow_2</bpmn:outgoing>
</bpmn:callActivity>
<bpmn:callActivity id="callSecond" name="둘째 문장" calledElement="jobQuery">
  <bpmn:extensionElements>
    <camunda:inputOutput>
      <camunda:inputParameter name="sql">UPDATE TB_YYY SET USE_YN = 'N' WHERE BASE_DT = :baseDt</camunda:inputParameter>
    </camunda:inputOutput>
  </bpmn:extensionElements>
  <bpmn:incoming>flow_2</bpmn:incoming>
  <bpmn:outgoing>flow_3</bpmn:outgoing>
</bpmn:callActivity>
```

- 위 예에서 `:baseDt` 는 작업의 변수 표에 선언한 변수입니다(예: DATE, 값 `:yesterday`).
- 업무 서비스(예: `dma^^termMng`)와 내장 서비스를 한 BPMN 에서 차례로 연결할 수 있고, 여러 단계로 중첩해도 됩니다.

### 지켜야 할 규칙

- 내장 서비스는 **같은 스레드의 연결 서브서비스**(기본값)로 호출할 때만 동작합니다. `createNewService=true`, 병렬 게이트웨이, 병렬 다중 인스턴스 안에서 호출하면 `예약 실행 밖에서는 호출할 수 없습니다.` 로 거절됩니다.
- `createNewService=true` 는 사용하지 않습니다. 새 스레드에서 실행되어 실행 범위가 없고, OASIS 의 전역 50초 상한과 결과 null 문제도 있습니다.
- 내장 서비스를 웹 요청(`/api/모듈/oasis/jobQuery/run` 등)으로 직접 호출하면 같은 문구로 거절됩니다. 예약 실행 진입점이 연 실행 범위 안에서만 동작합니다.
- 예약 작업 진입점은 이미 실행 범위가 열려 있으면 거절합니다. 서비스 중첩은 연결 서브서비스로만 합니다.

## 한 트랜잭션 규칙

| 상황 | 동작 |
|---|---|
| 대상 서비스 | 서비스 하나가 자체 트랜잭션 하나로 실행됩니다. 진입점은 트랜잭션 밖의 일반 Java 코드입니다 |
| 연결 서브서비스 | 부모와 같은 스레드, 같은 트랜잭션입니다. 사용자 BPMN 이 연결한 여러 단계는 한 트랜잭션으로 처리됩니다 |
| 정상 종료 | 가장 바깥 서비스가 끝날 때 커밋됩니다 |
| 실패, 시간 초과(쿼리 시간 초과) | 대상 트랜잭션이 롤백됩니다. 연결 서브서비스로 엮은 단계도 함께 롤백됩니다 |
| 실패 기록 | 대상 트랜잭션과 분리된 짧은 트랜잭션(`REQUIRES_NEW`)으로 기록합니다. 대상이 롤백되어도 실패 기록은 남습니다 |

다음 작업은 대상 트랜잭션 밖에서 이미 커밋되므로 롤백되지 않습니다. 이런 작업은 다시 실행해도 결과가 같도록(멱등) 만듭니다.

- `createNewService=true` 로 호출한 업무 서브서비스(자체 트랜잭션으로 별도 커밋합니다)
- OASIS 의 커밋 요청 이벤트로 묶음마다 중간 커밋하는 작업
- `alwaysCommit` 트랜잭션 관리자로 저장한 내용

## 시간 초과

- 시간 초과는 실행 진입점이 감시합니다. 한도를 넘기면 상태를 TIMEOUT 으로 기록하고 실행 스레드에 중단(인터럽트)을 요청합니다.
- 인터럽트로는 실행 중인 JDBC 문장을 멈출 수 없습니다. 그래서 내장 서비스(`jobQuery`, 수집의 SQL 원천)는 **문장마다 DB 쿼리 시간 초과를 설정합니다.** 값은 이 시도의 마감까지 남은 시간(초, 올림, 최소 1초)입니다. 수집 SQL 원천은 이 값과 10초 중 작은 값을 사용합니다.
- 쿼리 시간 초과가 발생하면 Oracle 이 문장을 취소(ORA-01013)하고 대상 트랜잭션이 롤백됩니다. 상태는 FAIL 이 아니라 TIMEOUT(`쿼리 시간 초과`)입니다.
- **사용자 BPMN 과 코드 처리기에는 이 강제 설정이 없습니다.** 긴 SQL 에는 쿼리 시간 초과를 직접 설정할 것을 권장합니다. 설정하지 않으면 TIMEOUT 으로 기록된 뒤에도 작업이 끝까지 실행되어 커밋될 수 있습니다. 이때 늦게 도착한 결과로 이력을 덮어쓰지는 않습니다. 시간 초과를 감지하면 모듈 로그에 `예약 작업 시간 초과 — 실행 스레드를 인터럽트합니다` 경고가 기록됩니다. 늦은 결과는 감시가 먼저 시간 초과를 기록했으면 경고 없이 버립니다. 정리 작업이 먼저 종료 처리했으면 `늦은 결과를 버립니다` 경고가 기록됩니다.
- OASIS 의 `timeoutSecond` 로는 대신할 수 없습니다. 값이 전역 50초로 고정되어 있고 `createNewService=true` 서브서비스에만 적용되며, 시간을 넘기면 결과가 null 이 되어 오류가 발생합니다.
- 시간 초과 값은 작업마다 정합니다(10-86400초). 처리기의 `defaultTimeout()` 은 자동 생성되는 작업의 초기값입니다.

## 놓친 회차 한 번 실행(MISFIRE_RUN_YN)

- 늦은 회차(`DB_NOW - NEXT_RUN_AT` 이 2분 초과)는 기본적으로 따라잡지 않고 `SKIP`(놓친 회차를 건너뜀) 한 건만 기록합니다. 작업 정의 칼럼 `TB_MCM_JOB_DEF.MISFIRE_RUN_YN`(`Y`·`N`, 기본 `N`, Flyway V7)이 `Y` 면 건너뛰지 않고 한 번 실행합니다.
- 판정은 `JobDispatchService.decide(lateness, misfireRunOnce, overlapping)` 한 곳에서 합니다(DB 없이 단위 시험 가능). 결과는 `SKIP_LATE`, `SKIP_OVERLAP`, `RUN`, `RUN_MISSED` 입니다. 옵션이 꺼져 있으면 늦은 회차는 겹침을 확인하지 않고 `SKIP_LATE` 입니다. 옵션이 켜져 있으면 늦은 회차는 겹침 검사를 거친 뒤 `RUN_MISSED` 입니다.
- `RUN_MISSED` 의 실행 기록은 `TRIGGER_TP='C'`(일정은 `S`, 지금 실행은 `M`)입니다. V7 이 `CK_TB_MCM_JOB_RUN_TRG` 를 `('S','M','C')` 로 변경합니다. `SCHED_AT` 은 놓친 첫 회차(`NEXT_RUN_AT` 초 단위)입니다. 같은 회차를 두 MCM 이 동시에 처리해도 PK `(JOB_ID, SCHED_AT, 'C')` 때문에 한 번만 생성됩니다.
- 한 번만 실행되는 이유: 다음 시각을 항상 `max(회차, DB_NOW)` 뒤로 계산하므로 놓친 회차는 한 건으로 합쳐집니다. 이력에서는 MSG 가 아니라 `TRIGGER_TP` 로 구분합니다. 모듈이 결과를 갱신할 때 MSG 를 덮어쓰기 때문입니다.
- `:prevRunAt` 은 `TRIGGER_TP IN ('S','C')` 의 직전 정상 회차입니다. `M` 은 구간을 당기지 않습니다.
- 화면 저장 요청(`jobSchedMng/save`)은 `misfireRunYn`(`Y`·`N`)을 받습니다. 값이 없으면 새 작업은 `N`, 기존 작업은 현재 값을 유지합니다. 그 밖의 값은 거절합니다. 상세 응답에도 `misfireRunYn` 이 포함됩니다.
- V7 은 멱등입니다(칼럼·제약이 있으면 건너뛰고, `TRIGGER_TP` 제약은 `'C'` 가 없을 때만 다시 만듭니다).

## 로그와 실행 기록에 남는 것

| 무엇 | 어디에 |
|---|---|
| 매분 트리거의 시작과 끝 두 줄 | sch 로그 파일 |
| 판정과 선점의 SQL·bind 줄, 모듈 호출과 접수 결과 | MCM 업무 로그(서비스 `jobDispatch`) |
| 「지금 실행」의 이력 INSERT | MCM 업무 로그(서비스 `jobSchedMng`) |
| 모듈에서 실행한 서비스 전체(진입점 시작·끝 줄, 대상과 서브서비스 로그), 결과 갱신 SQL, 늦은 결과 경고 | **그 모듈의 업무 로그** |
| 코드 작업·처리기 등록 MERGE | 그 모듈의 업무 로그 |

- 실행 이력의 `MSG` 에는 결과 코드와 사용자용 메시지만 기록합니다. SQL 원문, 주소, 인증값, DB 원문 오류 메시지는 포함하지 않습니다. 시스템 오류는 예외 종류 이름만 기록합니다.
- 로그에도 SQL 원문이나 인증값이 기록되지 않도록 예외 메시지를 작성할 때 주의합니다.
- 모듈에서 실행한 서비스의 로그 줄은 서비스 ID 가 `sch.` 로 시작하지 않습니다. 그래서 sch 파일이 아니라 그 모듈의 업무 로그에 기록됩니다.

### 서비스 태그로 로그 찾기

1. 예약 작업 관리 화면에서 작업을 선택하고, 실행 이력에서 확인할 회차 행을 찾습니다.
2. 행의 「실행 서버」(호스트:앱 이름:프로세스 번호)와 「서비스 태그」를 확인합니다.
3. 로그 뷰어에서 그 서버를 선택하고 서비스 태그로 검색합니다. 진입점의 시작·끝 줄, 대상 서비스와 서브서비스의 로그, 결과 갱신 SQL 이 같은 태그로 묶여 있습니다.
4. MCM 쪽 판정과 호출 로그는 서비스 `jobDispatch` 로 찾습니다. 이력의 실행 ID(`runId`)로 모듈 쪽 로그와 연결해 확인합니다.

## 점검 목록

- [ ] 처리기 ID 가 `[A-Za-z0-9_.-]{1,60}` 이고 다른 처리기와 중복되지 않는다
- [ ] `module()` 이 처리기를 둔 앱의 모듈 키와 같다
- [ ] 기본 일정이 있다면 crontab 5칸이고 `일`과 `요일`을 동시에 제한하지 않았다
- [ ] 같은 회차가 중복 실행되거나 다시 실행되어도 결과가 같다(멱등)
- [ ] 실패하면 예외를 발생시키고, 메시지에 SQL 원문이나 인증값이 없다
- [ ] 긴 SQL 에는 쿼리 시간 초과가 설정되어 있다
- [ ] 사용자 BPMN 에서 내장 서비스를 `createNewService`, 병렬 게이트웨이, 병렬 다중 인스턴스 안에서 호출하지 않았다
- [ ] 사용자 BPMN 의 서비스 ID 가 `jobCode`, `jobQuery`, `jobCollect`, `jobDispatch` 가 아니다
- [ ] 쿼리 안의 `:이름` 을 작업의 변수 표에 선언했다

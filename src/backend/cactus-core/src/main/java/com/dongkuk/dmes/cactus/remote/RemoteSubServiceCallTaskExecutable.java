package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.dmes.cactus.audit.CactusAudit;
import com.dongkuk.oasis.TypeReference;
import com.dongkuk.oasis.TypedObject;
import com.dongkuk.oasis.audit.Audit;
import com.dongkuk.oasis.context.DefaultProcessContext;
import com.dongkuk.oasis.context.DefaultServiceContext;
import com.dongkuk.oasis.context.ExecutableContext;
import com.dongkuk.oasis.context.SubProcessResult;
import com.dongkuk.oasis.execution.Executable;
import com.dongkuk.oasis.execution.ExecutionResult;
import com.dongkuk.oasis.execution.UnmodifiableExecutionResult;
import com.dongkuk.oasis.model.PropertyNames;
import com.dongkuk.oasis.model.activity.SubServiceCallTask;
import java.util.List;
import java.util.Map;

/**
 * 다른 모듈의 BPMN 서비스를 HTTP 로 부르는 callActivity 실행기.
 *
 * <p>결과는 로컬 callActivity 와 같은 {@link SubProcessResult} 로 돌려준다 — 다음 태스크에서 {@code codeResult.list} 처럼 같은 식으로 꺼내고,
 * 목록의 형({@code List<Map<String, Object>>})도 유지된다. 호출한 사용자·txId·깊이는 ThreadLocal 이 아니라 {@code ServiceContext} 의 감사
 * 객체에서 읽는다 — 병렬 스레드에는 ThreadLocal 값이 없다.
 */
final class RemoteSubServiceCallTaskExecutable implements Executable {

    private static final TypeReference<List<Map<String, Object>>> ROWS = new TypeReference<>() {
    };

    private final SubServiceCallTask task;
    private final RemoteCallProperties properties;
    private final RemoteOasisClient client;

    RemoteSubServiceCallTaskExecutable(SubServiceCallTask task, RemoteCallProperties properties, RemoteOasisClient client) {
        this.task = task;
        this.properties = properties;
        this.client = client;
    }

    @Override
    public boolean canAcceptProperty(String propertyName) {
        return PropertyNames.INPUT_KEY.equals(propertyName) || PropertyNames.OUTPUT_KEY.equals(propertyName)
                || RemoteCallProperties.NAMES.contains(propertyName);
    }

    @Override
    public ExecutionResult execute(ExecutableContext context) {
        RemoteInputs inputs = RemoteInputs.collect(task, context);
        Audit raw = context.serviceContext().audit();
        CactusAudit audit = raw instanceof CactusAudit a ? a : new CactusAudit(null, null, null);

        RemoteResult result = client.call(new RemoteCall(properties.module(), task.serviceId(), properties.action(),
                inputs.params(), inputs.grids(), audit.menuId(), audit.serviceId(), audit.originUser(), audit.txId(),
                audit.callDepth() + 1, properties.timeout()));

        return new UnmodifiableExecutionResult(new TypedObject(asLocalResult(result)));
    }

    private static SubProcessResult asLocalResult(RemoteResult result) {
        DefaultProcessContext outputs = new DefaultProcessContext(new DefaultServiceContext());
        result.data().forEach((key, value) -> outputs.add(key, RemoteTypes.typed(value)));
        result.grids().forEach((key, rows) -> outputs.add(key, new TypedObject(rows, ROWS)));
        return new SubProcessResult(outputs);
    }
}

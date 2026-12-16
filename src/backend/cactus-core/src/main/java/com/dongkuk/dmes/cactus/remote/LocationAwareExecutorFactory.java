package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.oasis.ClassNameResolver;
import com.dongkuk.oasis.TypedObject;
import com.dongkuk.oasis.execution.ElementExecutor;
import com.dongkuk.oasis.execution.Executable;
import com.dongkuk.oasis.execution.ExecutorResolver;
import com.dongkuk.oasis.executors.CoreElementExecutor;
import com.dongkuk.oasis.executors.CoreExecutorResolver;
import com.dongkuk.oasis.executors.StopWatchElementExecutor;
import com.dongkuk.oasis.factories.ProcessStaterAndElementExecutorFactory;
import com.dongkuk.oasis.model.Element;
import com.dongkuk.oasis.model.InputOutputContainer;
import com.dongkuk.oasis.model.activity.SubServiceCallTask;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * callActivity 의 {@code module} 속성을 보고 실행기를 고르는 팩토리(ADR 0004).
 *
 * <table>
 * <tr><th>callActivity</th><th>실행기</th></tr>
 * <tr><td>module 없음</td><td>oasis 기존 실행기(동작 그대로)</td></tr>
 * <tr><td>module = 자기 모듈</td><td>oasis 기존 실행기 + {@code action} 을 하위 서비스 입력으로 전달</td></tr>
 * <tr><td>module = 다른 모듈</td><td>{@link RemoteSubServiceCallTaskExecutable}(HTTP)</td></tr>
 * </table>
 *
 * <p>하위 프로세스·병렬 실행도 이 팩토리로 다시 조립되므로 그 안의 callActivity 에도 똑같이 적용된다.
 */
public final class LocationAwareExecutorFactory extends ProcessStaterAndElementExecutorFactory {

    private final ClassNameResolver classNameResolver;
    private final int maxThreads;
    private final int timeoutSecond;
    private final RemoteOasisClient client;

    public LocationAwareExecutorFactory(ClassNameResolver classNameResolver, int maxThreads, int timeoutSecond, RemoteOasisClient client) {
        super(classNameResolver, maxThreads, timeoutSecond);
        this.classNameResolver = classNameResolver;
        this.maxThreads = maxThreads;
        this.timeoutSecond = timeoutSecond;
        this.client = client;
    }

    @Override
    public ElementExecutor generateElementExecutor() {
        ExecutorResolver core = new CoreExecutorResolver(classNameResolver, this, this, maxThreads, timeoutSecond);
        return new StopWatchElementExecutor(new CoreElementExecutor(element -> find(core, element)));
    }

    private Executable find(ExecutorResolver core, Element element) {
        if (!(element instanceof SubServiceCallTask task) || task.getProperty(RemoteCallProperties.MODULE) == null) {
            return core.find(element);
        }
        RemoteCallProperties properties = RemoteCallProperties.of(task);
        if (properties.module().equalsIgnoreCase(client.selfModule())) {
            return new LocalModuleCallExecutable(core.find(withAction(task, properties.action())));
        }
        return new RemoteSubServiceCallTaskExecutable(task, properties, client);
    }

    /**
     * 로컬 실행기는 {@code action} 속성을 모른다. 그대로 맡기면 하위 서비스가 호출한 서비스의 action 으로 분기해 원격일 때와 결과가 달라진다.
     * ioMapping 입력에 action 을 더한 사본을 맡긴다. 실행기는 사본의 입력·속성·서비스 ID 만 쓰고 흐름은 원래 요소로 정한다.
     */
    private static SubServiceCallTask withAction(SubServiceCallTask task, String action) {
        Map<String, TypedObject> inputs = new LinkedHashMap<>(task.inputs().export());
        inputs.put(RemoteCallProperties.ACTION, new TypedObject(action));
        return new SubServiceCallTask(task.getId(), task.getName(), task.properties(), task.conditionalFlows(), task.defaultFlow(),
                task.sequenceFlow(), new InputOutputContainer(inputs), task.outputs(), task.serviceId(), task);
    }
}
